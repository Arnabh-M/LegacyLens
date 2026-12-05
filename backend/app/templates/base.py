"""Vetted query templates (BUILD_PLAN 10.2): the shared machinery.

A template is a question we know how to answer safely. It has:
  * params        typed settings (an entity id of an accepted type, a bounded int, an enum)
  * describe()    the plain-English interpretation shown before anything runs
  * cypher()      the exact query text. Only allow-listed labels/relationship types and validated
                  integers are placed in the text; every value is a $parameter (D-040)
  * summarize()   the one-line answer

Query templates return rows shaped `n` (node map), `hop`, `dir`, `edges` (relationship maps that
explain why the node is in the answer) and optionally `note`. `run()` turns them into an AskAnswer.
"""

from __future__ import annotations

import re
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import Any, Literal

from app.config import get_settings
from app.db.driver import run_read
from app.db.graphio import NODE, BadId, parse_id, to_edge, to_node
from app.impact.traversal import load_start
from app.models.ask import AnswerRow, AskAnswer, ParamSpec
from app.models.graph import GraphEdge, GraphNode

# Projections used in template text.
N = "b{.*, _label: labels(b)[0]}"
RELS = ("[r IN rels | {id: elementId(r), type: type(r), source: startNode(r).uid, "
        "target: endNode(r).uid, props: properties(r)}]")
ANSWER_CAP = 140  # nodes on the answer map (the 150 cap, minus a little room)


class BadParams(ValueError):
    """Template parameters that don't validate (HTTP 422)."""


@dataclass(frozen=True)
class Param:
    name: str
    kind: Literal["entity", "int", "enum", "text"]
    label: str
    default: Any = None
    labels: tuple[str, ...] = ()  # entity: the node types accepted
    options: tuple[str, ...] = ()  # enum
    lo: int | None = None  # int bounds
    hi: int | None = None
    required: bool = True
    pattern: str | None = None  # text

    def spec(self, value: Any) -> ParamSpec:
        return ParamSpec(name=self.name, kind=self.kind,
                         label=self.label, value=value, options=list(self.options),
                         min=self.lo, max=self.hi, labels=list(self.labels))


Names = Callable[[str], str]  # id -> display name
Rows = list[dict[str, Any]]


@dataclass(frozen=True)
class Template:
    intent: str
    title: str
    params: tuple[Param, ...]
    examples: tuple[str, ...]
    describe: Callable[[dict[str, Any], Names], str]
    cypher: Callable[[dict[str, Any]], str]
    summarize: Callable[[AskAnswer, dict[str, Any], Names], str]
    anchor: str | None = None  # the entity param drawn in the middle (None: the system)
    run_as: Literal["answer", "impact"] = "answer"
    note: Callable[[dict[str, Any]], str] | None = None
    bind: Callable[[dict[str, Any]], dict[str, Any]] | None = None  # extra $params
    execute: Callable[[dict[str, Any]], Awaitable[AskAnswer]] | None = None  # custom runner
    follow_ups: tuple[str, ...] = field(default=())

    def entity_params(self) -> list[Param]:
        return [p for p in self.params if p.kind == "entity"]

    def specs(self, values: dict[str, Any]) -> list[ParamSpec]:
        return [p.spec(values.get(p.name)) for p in self.params]


# ------------------------------------------------------------------------------- validation
def validate(t: Template, raw: dict[str, Any]) -> dict[str, Any]:
    """Return clean params, or raise BadParams. Never trusts the client's values."""
    out: dict[str, Any] = {}
    unknown = set(raw) - {p.name for p in t.params}
    if unknown:
        raise BadParams(f"Unknown setting(s) for {t.intent}: {', '.join(sorted(unknown))}")
    for p in t.params:
        v = raw.get(p.name, p.default)
        if v is None or v == "":
            if p.required and p.default is None:
                raise BadParams(f"{p.label} is missing")
            out[p.name] = p.default
            continue
        if p.kind == "entity":
            try:
                label, uid = parse_id(str(v))
            except BadId as exc:
                raise BadParams(str(exc)) from exc
            if label not in p.labels:
                raise BadParams(f"{p.label} must be one of: {', '.join(p.labels)}")
            out[p.name] = uid
        elif p.kind == "int":
            try:
                n = int(v)
            except (TypeError, ValueError) as exc:
                raise BadParams(f"{p.label} must be a whole number") from exc
            lo = p.lo if p.lo is not None else n
            out[p.name] = max(lo, min(n, p.hi if p.hi is not None else n))
        elif p.kind == "enum":
            if str(v) not in p.options:
                raise BadParams(f"{p.label} must be one of: {', '.join(p.options)}")
            out[p.name] = str(v)
        else:  # text: only what the pattern allows
            s = str(v).strip()[:40]
            if p.pattern and not re.fullmatch(p.pattern, s):
                raise BadParams(f"{p.label} doesn't look right")
            out[p.name] = s
    return out


def label_of(uid: str | None) -> str | None:
    return uid.split(":", 1)[0] if uid else None


def key_of(uid: str) -> str:
    """'Domain:LOANS' -> 'LOANS', the node's name for most labels."""
    return uid.split(":", 1)[1]


def default_name(uid: str) -> str:
    label, key = uid.split(":", 1)
    if label in ("Paragraph", "Column") and "." in key:
        owner, name = key.split(".", 1)
        return f"{name} ({'program' if label == 'Paragraph' else 'table'} {owner})"
    return key


def bounded(n: int, lo: int = 1, hi: int = 5) -> int:
    """Variable-length bounds can't be Cypher parameters, so a validated int goes in the text."""
    return max(lo, min(int(n), hi))


# ------------------------------------------------------------------------------- running
async def system_node() -> GraphNode:
    rows = await run_read(f"MATCH (n:System) RETURN {NODE} AS n LIMIT 1")
    return to_node(rows[0]["n"], hop=0)


async def run(t: Template, params: dict[str, Any], names: Names) -> AskAnswer:
    if t.execute is not None:
        return await t.execute(params)
    text = t.cypher(params)
    bind = {k: v for k, v in params.items() if v is not None}
    if t.bind:
        bind.update(t.bind(params))
    bind.setdefault("limit", ANSWER_CAP)
    rows = await run_read(text, bind)
    anchor_id = params.get(t.anchor) if t.anchor else None
    anchor = None
    if not any(int(r.get("hop") or 0) == 0 for r in rows):  # else the answer has its own start
        anchor = await load_start(anchor_id) if anchor_id else await system_node()
    answer = build(t, params, rows, text, anchor)
    answer.answerSummary = t.summarize(answer, params, names)
    return answer


def build(t: Template, params: dict[str, Any], rows: Rows, text: str,
          anchor: GraphNode | None = None) -> AskAnswer:
    """Rows -> nodes (each at its nearest hop), the edges that explain them, and the list.
    The anchor (drawn in the middle) is a node of the answer but not a row of its list."""
    nodes: dict[str, GraphNode] = {anchor.id: anchor} if anchor else {}
    edges: dict[str, GraphEdge] = {}
    out_rows: list[AnswerRow] = []
    for r in rows:
        node = to_node(dict(r["n"]), hop=int(r.get("hop") or 0),
                       direction=r.get("dir") or "downstream")
        seen = nodes.get(node.id)
        if seen is None:
            nodes[node.id] = node
            note = t.note(r) if t.note else str(r.get("note") or "")
            risk = node.props.get("riskScore")
            out_rows.append(AnswerRow(id=node.id, label=node.label, name=node.name,
                                      hop=node.hop or 0, note=note,
                                      riskScore=int(risk) if risk is not None else None))
        elif (node.hop or 0) < (seen.hop or 0):
            seen.hop = node.hop
        for e in r.get("edges") or []:
            edges.setdefault(e["id"], to_edge(e))
    anchor = anchor or next((n for n in nodes.values() if n.hop == 0), None)
    kept = [e for e in edges.values() if e.source in nodes and e.target in nodes]
    limit = int(params.get("limit") or ANSWER_CAP)
    return AskAnswer(intent=t.intent, title=t.title, anchor=anchor, answerSummary="",
                     nodes=list(nodes.values()), edges=kept, rows=out_rows, cypher=text,
                     params=params, runAs=t.run_as, totalAvailable=len(out_rows),
                     truncated=len(rows) >= min(limit, get_settings().max_limit))


def plural(n: int, one: str, many: str | None = None) -> str:
    return f"{n} {one if n == 1 else (many or one + 's')}"


def names_list(items: list[str], most: int = 5) -> str:
    if not items:
        return ""
    shown = items[:most]
    more = len(items) - len(shown)
    text = ", ".join(shown[:-1]) + (" and " if len(shown) > 1 else "") + shown[-1] \
        if not more else ", ".join(shown) + f" and {more} more"
    return text
