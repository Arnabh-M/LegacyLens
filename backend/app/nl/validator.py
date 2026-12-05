"""Validator for LLM-written Cypher (BUILD_PLAN 10.4, D-051). Nothing the LLM writes reaches Neo4j
without passing all of this.

Static part (`validate_static`, pure, unit-tested with malicious inputs):
  1. one statement, at most 3000 characters, printable ASCII outside string literals;
  2. string literals and comments are blanked first, so a keyword inside '...' or // ... neither
     hides nor triggers anything;
  3. no write or admin keyword, no procedure call (only CALL { } / CALL (x) { } subqueries), no
     apoc./dbms./gds./db. function, no EXPLAIN/PROFILE/CYPHER prefixes;
  4. reads like a query (starts with MATCH/OPTIONAL MATCH/WITH/UNWIND/CALL/RETURN, has RETURN);
  5. every label and relationship type exists in the discovered schema;
  6. variable-length paths bounded by max depth (rewritten, e.g. * -> *1..5);
  7. LIMIT at most 300 (clamped, or appended; a top-level UNION is wrapped first);
  8. parameters: plain names, scalar (or list of scalar) values, every $name supplied.
Every rewrite is reported, so the Cypher shown on the card is exactly the Cypher that runs.

Database part (`check_plan`): EXPLAIN in a read transaction; reject on error or if the plan has
any write operator. Execution then uses run_read (read transaction + timeout) as a last line.
"""

from __future__ import annotations

import re
from collections.abc import Collection
from dataclasses import dataclass, field
from typing import Any

from rapidfuzz import process

MAX_CHARS = 3000

# Write clauses and anything that changes what or where a query runs. Admin commands (SHOW,
# START, STOP…) can only begin a statement, and a query must begin with a read clause (_STARTS).
FORBIDDEN = ("CREATE", "MERGE", "DELETE", "DETACH", "SET", "REMOVE", "DROP", "FOREACH", "LOAD",
             "PERIODIC", r"IN\s+TRANSACTIONS", "USE", "GRANT", "DENY", "REVOKE", "ALTER",
             "EXPLAIN", "PROFILE", "CYPHER", "INSERT")
_FORBIDDEN = re.compile(r"(?<![\w.$`])(" + "|".join(FORBIDDEN) + r")(?![\w`])", re.I)
_NAMESPACE = re.compile(r"(?<![\w.$`])(apoc|dbms|gds|db|genai|tx)\s*\.", re.I)
_CALL = re.compile(r"(?<![\w.$`])CALL\b\s*(.)", re.I | re.S)
_STARTS = re.compile(r"^\s*(MATCH|OPTIONAL\s+MATCH|WITH|UNWIND|CALL|RETURN)\b", re.I)
_RETURN = re.compile(r"(?<![\w.$`])RETURN\b", re.I)
_PARAM = re.compile(r"\$(\w+|`)")
_NAME = re.compile(r"\s*!?\s*(`[^`]+`|[A-Za-z_][A-Za-z0-9_]*)")
_MORE = re.compile(r"\s*[|&:]\s*!?\s*(`[^`]+`|[A-Za-z_][A-Za-z0-9_]*)")
_SUBQUERY_WORD = re.compile(r"(?:CALL|EXISTS|COUNT|COLLECT)\s*$", re.I)
_CALL_SCOPE = re.compile(r"CALL\s*\([^()]*\)\s*$", re.I)
_VARLEN = re.compile(r"\*\s*(\d+)?\s*(\.\.\s*(\d+)?)?")
_QUANT = re.compile(r"\{\s*(\d*)\s*(,\s*(\d*))?\s*\}")
_LIMIT = re.compile(r"(?<![\w.$`])LIMIT\b", re.I)
_UNION = re.compile(r"(?<![\w.$`])UNION\b", re.I)
_PATH_HINT = re.compile(r"-\[|\]-|->|<-|--")
_PARAM_NAME = re.compile(r"^[A-Za-z_][A-Za-z0-9_]{0,30}$")
WRITE_OPS = re.compile(r"^(Create|Merge|Delete|DetachDelete|Set|Remove|Foreach|LoadCSV|"
                       r"ProcedureCall|EmptyResult|Transaction|LockNodes|SystemCommand)", re.I)


class UnsafeCypher(ValueError):
    """The query was rejected. The message is plain English, safe to show and to feed back to
    the LLM for one retry."""


@dataclass
class Checked:
    cypher: str
    params: dict[str, Any]
    checks: list[str] = field(default_factory=list)


# ------------------------------------------------------------------------------- masking
def mask(text: str) -> str:
    """Same length as `text`; string-literal contents and comments become spaces (quotes kept).
    Backtick identifiers are kept: they are names, and names are checked."""
    out = list(text)
    i, n = 0, len(text)
    while i < n:
        c = text[i]
        if c in "'\"":
            j = i + 1
            while j < n and text[j] != c:
                if text[j] == "\\":
                    out[j] = " "
                    j += 1
                    if j >= n:
                        break
                out[j] = " "
                j += 1
            if j >= n:
                raise UnsafeCypher("The query has a string that is never closed")
            i = j + 1
        elif c == "`":
            j = text.find("`", i + 1)
            if j < 0:
                raise UnsafeCypher("The query has a quoted name that is never closed")
            i = j + 1
        elif text.startswith("//", i):
            j = text.find("\n", i)
            j = n if j < 0 else j
            for k in range(i, j):
                out[k] = " "
            i = j
        elif text.startswith("/*", i):
            j = text.find("*/", i + 2)
            if j < 0:
                raise UnsafeCypher("The query has a comment that is never closed")
            for k in range(i, j + 2):
                out[k] = " "
            i = j + 2
        else:
            i += 1
    return "".join(out)


# ------------------------------------------------------------------------------- structure
@dataclass
class _Bracket:
    char: str
    start: int
    kind: str  # node | rel | list | map | sub | quant | paren
    end: int = -1


def _prev_text(m: str, i: int, width: int = 40) -> str:
    return m[max(0, i - width):i].rstrip()


def brackets(m: str) -> list[_Bracket]:
    """Every bracket pair in the masked text, with what it is."""
    pairs = {")": "(", "]": "[", "}": "{"}
    stack: list[_Bracket] = []
    done: list[_Bracket] = []
    for i, c in enumerate(m):
        if c in "([{":
            before = _prev_text(m, i)
            if c == "[":
                kind = "rel" if before.endswith("-") or before.endswith("<") else "list"
            elif c == "{":
                close = m.find("}", i)
                if _SUBQUERY_WORD.search(before) or _CALL_SCOPE.search(before):
                    kind = "sub"
                elif close > 0 and re.fullmatch(r"\s*\d*\s*(,\s*\d*\s*)?", m[i + 1:close]) and \
                        before.endswith(")"):
                    kind = "quant"
                else:
                    kind = "map"
            else:
                kind = "paren"
            stack.append(_Bracket(c, i, kind))
        elif c in ")]}":
            if not stack or stack[-1].char != pairs[c]:
                raise UnsafeCypher("The query's brackets don't match")
            b = stack.pop()
            b.end = i
            done.append(b)
    if stack:
        raise UnsafeCypher("The query's brackets don't match")
    return sorted(done, key=lambda b: b.start)


def _innermost(bs: list[_Bracket], i: int) -> _Bracket | None:
    inner = None
    for b in bs:
        if b.start < i < b.end and (inner is None or b.start > inner.start):
            inner = b
    return inner


def names_used(m: str, bs: list[_Bracket]) -> tuple[set[str], set[str]]:
    """(labels, relationship types) written after ':' in patterns and label predicates."""
    labels: set[str] = set()
    types: set[str] = set()
    for i, c in enumerate(m):
        if c != ":":
            continue
        inner = _innermost(bs, i)
        if inner is not None and inner.kind in ("map", "quant"):
            continue  # a map key, e.g. {name: 'X'}
        first = _NAME.match(m, i + 1)
        if not first:
            continue
        found = [first.group(1)]
        pos = first.end()
        while (more := _MORE.match(m, pos)) is not None:
            found.append(more.group(1))
            pos = more.end()
        target = types if inner is not None and inner.kind == "rel" else labels
        target.update(f.strip("`") for f in found)
    return labels, types


def _unknown(kind: str, bad: set[str], known: Collection[str]) -> UnsafeCypher:
    name = sorted(bad)[0]
    near = process.extractOne(name, list(known))
    hint = f" Did you mean `{near[0]}`?" if near and near[1] >= 70 else ""
    return UnsafeCypher(f"The query uses the {kind} `{name}`, which this database doesn't have."
                        f"{hint}")


# ------------------------------------------------------------------------------- rewrites
def _bound_paths(text: str, m: str, bs: list[_Bracket], max_depth: int,
                 checks: list[str]) -> tuple[str, str]:
    edits: list[tuple[int, int, str]] = []
    for b in bs:
        if b.kind != "rel":
            continue
        inner = m[b.start + 1:b.end]
        for v in _VARLEN.finditer(inner):
            if _innermost(bs, b.start + 1 + v.start()) is not b:
                continue
            lo, dots, hi = v.group(1), v.group(2), v.group(3)
            lo_n = int(lo) if lo else 1
            exact = dots is None and lo  # *3: exactly 3 hops
            hi_n = int(lo) if exact else int(hi) if hi else max_depth
            if lo_n > max_depth:
                raise UnsafeCypher(f"The query asks for paths longer than {max_depth} steps")
            new_hi = min(hi_n, max_depth)
            new = f"*{lo_n}" if dots is None and lo else f"*{lo_n}..{new_hi}"
            if hi_n > max_depth or (dots is not None and not hi) or (not lo and dots is None):
                checks.append(f"Path length capped at {max_depth} steps")
            start = b.start + 1 + v.start()
            edits.append((start, start + len(v.group(0)), new))
    for b in bs:
        if b.kind == "quant":
            q = _QUANT.fullmatch(m[b.start:b.end + 1])
            if not q:
                continue
            lo_n = int(q.group(1) or 0)
            exact = q.group(2) is None
            hi_n = lo_n if exact else int(q.group(3)) if q.group(3) else max_depth + 1
            if lo_n > max_depth:
                raise UnsafeCypher(f"The query asks for paths longer than {max_depth} steps")
            if hi_n > max_depth:
                checks.append(f"Path length capped at {max_depth} steps")
                edits.append((b.start, b.end + 1, f"{{{lo_n},{max_depth}}}"))
    for b in bs:  # ((a)-->(b))+ and ((a)-->(b))*: quantified path patterns
        if b.kind == "paren" and _PATH_HINT.search(m[b.start:b.end]):
            k = b.end + 1
            while k < len(m) and m[k] == " ":
                k += 1
            nxt = m[k + 1:].lstrip()[:1]  # `count(...) * 2` is arithmetic, not a quantifier
            if k < len(m) and m[k] in "+*" and not (nxt.isdigit() or nxt == "$"):
                lo_n = 1 if m[k] == "+" else 0
                checks.append(f"Path length capped at {max_depth} steps")
                edits.append((k, k + 1, f"{{{lo_n},{max_depth}}}"))
    for start, end, new in sorted(edits, reverse=True):
        text = text[:start] + new + text[end:]
        m = m[:start] + new + m[end:]
    return text, m


def _limit(text: str, m: str, params: dict[str, Any], max_limit: int,
           checks: list[str]) -> str:
    depth_zero_union = False
    bs = brackets(m)
    for u in _UNION.finditer(m):
        if _innermost(bs, u.start()) is None:
            depth_zero_union = True
    if depth_zero_union:
        checks.append(f"Combined results wrapped and limited to {max_limit} rows")
        return f"CALL () {{\n{text}\n}}\nRETURN *\nLIMIT {max_limit}"
    # The final LIMIT: a top-level LIMIT after the last top-level RETURN.
    top = [x for x in _RETURN.finditer(m) if _innermost(bs, x.start()) is None]
    after = top[-1].start() if top else 0
    lims = [x for x in _LIMIT.finditer(m)
            if x.start() > after and _innermost(bs, x.start()) is None]
    if not lims:
        checks.append(f"LIMIT {max_limit} added")
        return f"{text}\nLIMIT {max_limit}"
    lim = lims[-1]
    tail = m[lim.end():]
    value = tail.strip()
    if re.fullmatch(r"\$\w+", value):
        name = value[1:]
        raw = params.get(name)
        if not isinstance(raw, int) or isinstance(raw, bool):
            raise UnsafeCypher("The query's LIMIT must be a whole number")
        if raw > max_limit:
            params[name] = max_limit
            checks.append(f"LIMIT lowered to {max_limit}")
        return text
    if not re.fullmatch(r"\d+", value):
        raise UnsafeCypher("The query's final LIMIT must be a plain number")
    if int(value) > max_limit:
        checks.append(f"LIMIT lowered to {max_limit}")
        start = lim.end() + tail.index(value)
        return text[:start] + str(max_limit) + text[start + len(value):]
    return text


def _check_params(m: str, params: dict[str, Any]) -> dict[str, Any]:
    clean: dict[str, Any] = {}
    for k, v in (params or {}).items():
        if not _PARAM_NAME.match(str(k)):
            raise UnsafeCypher(f"The parameter name {k!r} isn't allowed")
        clean[str(k)] = _check_value(k, v)
    used = set()
    for p in _PARAM.finditer(m):
        if p.group(1) == "`" or p.group(1)[0].isdigit():
            raise UnsafeCypher("The query uses a parameter name that isn't allowed")
        used.add(p.group(1))
    missing = sorted(used - set(clean))
    if missing:
        raise UnsafeCypher(f"The query uses ${missing[0]} but gives it no value")
    return {k: v for k, v in clean.items() if k in used}


def _check_value(name: str, v: Any, nested: bool = False) -> Any:
    if v is None or isinstance(v, bool | int | float):
        return v
    if isinstance(v, str):
        if len(v) > 200:
            raise UnsafeCypher(f"The value of ${name} is too long")
        return v
    if isinstance(v, list) and not nested:
        if len(v) > 50:
            raise UnsafeCypher(f"${name} has too many values")
        return [_check_value(name, x, nested=True) for x in v]
    raise UnsafeCypher(f"The value of ${name} must be text, a number or a list of those")


# ------------------------------------------------------------------------------- entry points
def validate_static(text: str, params: dict[str, Any] | None, labels: Collection[str],
                    rel_types: Collection[str], max_depth: int = 5,
                    max_limit: int = 300) -> Checked:
    if not isinstance(text, str) or not text.strip():
        raise UnsafeCypher("The query is empty")
    text = text.strip()
    if len(text) > MAX_CHARS:
        raise UnsafeCypher("The query is too long")
    m = mask(text)
    while m.rstrip().endswith(";"):  # a trailing ';' is harmless: drop it
        cut = len(m.rstrip()) - 1
        text, m = text[:cut], m[:cut]
    if ";" in m:
        raise UnsafeCypher("Only one query at a time is allowed")
    if any(ord(c) > 126 or (ord(c) < 32 and c not in "\n\r\t") for c in m):
        raise UnsafeCypher("The query has unexpected characters outside text values")
    bad = _FORBIDDEN.search(m)
    if bad:
        raise UnsafeCypher(f"The query uses {bad.group(1).upper()}, which isn't allowed: "
                           f"queries may only read")
    for c in _CALL.finditer(m):
        if c.group(1) not in "{(":
            raise UnsafeCypher("The query calls a procedure, which isn't allowed "
                               "(only CALL { … } subqueries are)")
    ns = _NAMESPACE.search(m)
    if ns:
        raise UnsafeCypher(f"The query calls {ns.group(1)}.… functions, which aren't allowed")
    if not _STARTS.match(m):
        raise UnsafeCypher("The query must start with MATCH, OPTIONAL MATCH, WITH, UNWIND, CALL "
                           "or RETURN")
    if not _RETURN.search(m):
        raise UnsafeCypher("The query doesn't RETURN anything")
    bs = brackets(m)
    used_labels, used_types = names_used(m, bs)
    if bad_labels := used_labels - set(labels):
        raise _unknown("label", bad_labels, labels)
    if bad_types := used_types - set(rel_types):
        raise _unknown("relationship type", bad_types, rel_types)
    checks = ["Read-only", "Only known labels and relationships"]
    clean_params = _check_params(m, dict(params or {}))
    text, m = _bound_paths(text, m, bs, max_depth, checks)
    text = _limit(text, m, clean_params, max_limit, checks)
    return Checked(cypher=text, params=clean_params, checks=list(dict.fromkeys(checks)))


def plan_operators(plan: dict[str, Any] | None) -> list[str]:
    """All operator names of an EXPLAIN plan ('ProduceResults@neo4j' -> 'ProduceResults')."""
    out: list[str] = []
    stack = [plan] if plan else []
    while stack:
        p = stack.pop()
        out.append(str(p.get("operatorType", "")).split("@")[0])
        stack.extend(p.get("children") or [])
    return out


def check_operators(ops: list[str]) -> None:
    bad = [o for o in ops if WRITE_OPS.match(o)]
    if bad:
        raise UnsafeCypher(f"Neo4j's plan for the query contains {bad[0]}, which isn't a read")


async def check_plan(checked: Checked) -> Checked:
    """EXPLAIN (plans, never runs) in a read transaction; reject errors and write operators."""
    from neo4j.exceptions import Neo4jError

    from app.db.driver import explain

    try:
        plan = await explain(checked.cypher, checked.params)
    except Neo4jError as exc:
        first = (exc.message or "").strip().splitlines()[0][:200] if exc.message else ""
        raise UnsafeCypher(f"Neo4j couldn't plan the query: {first}") from exc
    check_operators(plan_operators(plan))
    checked.checks.append("Neo4j EXPLAIN passed")
    return checked
