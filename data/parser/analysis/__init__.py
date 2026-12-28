"""Offline source analysis. No graph access and no change to parse_directory."""

from collections import Counter, defaultdict
from pathlib import Path

from .model import Analysis, Diagnostic, Program, Statement
from .source import QUOTED, WORD, Token, lex, span, words
from .statements import extract
from .symbols import Scope


def analyze(
    path: Path | str,
    *,
    source_format: str = "auto",
    revision: str | None = None,
    root: Path | str | None = None,
) -> Analysis:
    """Inspect one source or a tree. root controls COPY lookup and evidence paths."""
    path = Path(path).resolve(strict=True)
    base = Path(root).resolve(strict=True) if root else path if path.is_dir() else path.parent
    books = defaultdict(list)
    sources = []
    for p in sorted(base.rglob("*")):
        if not p.is_file():
            continue
        if p.suffix.lower() in (".cpy", ".dcl"):
            books[p.stem.upper()].append(p)
        elif p.suffix.lower() in (".cbl", ".cob") and path in p.parents:
            sources.append(p)
    if path.is_file():
        sources = [path]
    result = Analysis([], [], [], revision)
    cache: dict[Path, list[Token]] = {}
    for p in sources:
        name = p.relative_to(base).as_posix()
        result.files.append(name)
        tokens = lex(p, name, source_format, result.diagnostics)
        w = words(tokens)
        starts = [i for i, x in enumerate(w[:-1]) if x == "PROGRAM-ID" and tokens[i + 1].period]
        if not starts:
            if tokens:
                result.diagnostics.append(Diagnostic("missing_program_id", name, span(tokens[:1])))
            continue
        for j, i in enumerate(starts):
            end = starts[j + 1] if j + 1 < len(starts) else len(tokens)
            if i + 2 >= end or not (WORD.fullmatch(w[i + 2]) or QUOTED.fullmatch(w[i + 2])):
                result.diagnostics.append(Diagnostic("missing_program_id", name, tokens[i].loc))
                continue
            identity = w[i + 2].strip("'\"").upper()
            if not identity or identity in ("DATA", "PROCEDURE", "ENVIRONMENT"):
                result.diagnostics.append(Diagnostic("missing_program_id", name, tokens[i].loc))
                continue
            program = Program(identity, f"{name}:{j + 1}:{identity}")
            result.programs.append(program)
            scope = Scope(program, base, books, cache, source_format, result.diagnostics)
            proc = next(
                (k for k in range(i + 3, end) if w[k : k + 2] == ["PROCEDURE", "DIVISION"]), end
            )
            scope.declarations(tokens[i + 3 : proc])
            period = next((k for k in range(proc, end) if tokens[k].period), None)
            if period is None:
                program.diagnostics.append(Diagnostic("missing_procedure", identity, tokens[i].loc))
                continue
            start = period + 1
            header = tokens[proc:start]
            program.statements.append(
                Statement(
                    "PROCEDURE DIVISION",
                    identity,
                    None,
                    None,
                    span(header),
                    " ".join(words(header)),
                )
            )
            stop = next(
                (
                    k
                    for k in range(start, end)
                    if w[k : k + 2]
                    in (["END", "PROGRAM"], ["IDENTIFICATION", "DIVISION"], ["ID", "DIVISION"])
                ),
                end,
            )
            extract(scope, tokens[start:stop])
    result.files.extend(sorted(p.relative_to(base).as_posix() for p in cache))
    return result


def summary(result: Analysis) -> dict:
    """Include recognized grammar with unresolved names, excluding rejected statements."""
    counts = Counter(dict.fromkeys(("MOVE", "COMPUTE", "ADD", "SUBTRACT"), 0))
    complete = counts.copy()
    calls = Counter(
        {
            f"{verb} {kind}": 0
            for verb in ("CALL", "CICS LINK", "CICS XCTL")
            for kind in ("literal", "variable")
        }
    )
    issues = Counter(d.code for d in result.diagnostics)
    for p in result.programs:
        issues.update(d.code for d in p.diagnostics)
        for s in p.statements:
            issues.update(d.code for d in s.diagnostics)
            if any(d.code == "unsupported_statement" for d in s.diagnostics):
                continue
            if s.kind in counts:
                counts[s.kind] += 1
                if not s.partial:
                    complete[s.kind] += 1
            if s.target:
                calls[f"{s.kind} {s.target.kind}"] += 1
    return dict(
        files=len(result.files),
        programs=len(result.programs),
        symbols=sum(len(p.symbols) for p in result.programs),
        conditions=sum(s.level == 88 for p in result.programs for s in p.symbols),
        statements=dict(counts),
        resolved_statements=dict(complete),
        targets=dict(calls),
        ambiguous_references=issues["ambiguous"],
        diagnostics=dict(issues),
        total_diagnostics=sum(issues.values()),
    )
