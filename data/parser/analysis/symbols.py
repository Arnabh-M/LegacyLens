"""Program-local declarations and conservative COPY expansion."""

import re
from collections import defaultdict
from pathlib import Path

from ..cobol_parser import RE_COPY_STMT, RE_PIC, RE_REDEFINES, RE_USAGE
from .model import Diagnostic, Evidence, Operand, Program, Symbol
from .source import QUOTED, WORD, Token, lex, sentences, span, words

STORAGE = {"WORKING-STORAGE", "LOCAL-STORAGE", "LINKAGE", "FILE"}


def _clauses(tokens: list[Token]) -> str:
    # Preserve punctuation within pictures without folding quoted VALUE contents into names.
    out = ""
    prev = None
    for t in tokens:
        if prev and (prev.endLine != t.loc.startLine or prev.endColumn + 1 != t.loc.startColumn):
            out += " "
        out += t.text
        prev = t.loc
    return out


class Scope:
    def __init__(
        self,
        program: Program,
        root: Path,
        books: dict[str, list[Path]],
        cache: dict[Path, list[Token]],
        fmt: str,
        issues: list[Diagnostic],
    ):
        self.program = program
        self.root, self.books, self.cache = root, books, cache
        self.fmt, self.issues = fmt, issues
        self.groups: list[Symbol] = []
        self.index: dict[str, list[Symbol]] = defaultdict(list)
        self.storage = ""

    def resolve(self, names: list[str], evidence: Evidence, errors: list[Diagnostic]) -> Operand:
        possible = []
        for sym in self.index.get(names[0], []):
            parents = iter(sym.qualified[1:])
            if all(q in parents for q in names[1:]):
                possible.append(sym)
        value = " OF ".join(names)
        if len(possible) == 1 and possible[0].is_storage:
            return Operand("variable", value, evidence, "resolved", possible[0].id)
        status = "ambiguous" if len(possible) > 1 else "unresolved"
        reason = "condition_name" if len(possible) == 1 else status
        errors.append(Diagnostic(reason, value, evidence))
        return Operand(
            "variable", value, evidence, status, candidates=tuple(x.id for x in possible)
        )

    def declarations(
        self, tokens: list[Token], chain: tuple[Path, ...] = (), includes: tuple[Evidence, ...] = ()
    ):
        for row, period in sentences(tokens):
            if not row:
                continue
            w = words(row)
            loc = span(row)
            if w[1:2] == ["SECTION"]:
                self.storage = w[0] if w[0] in STORAGE else ""
                self.groups.clear()
                continue
            if not self.storage:
                continue
            if not period:
                self.program.diagnostics.append(Diagnostic("missing_period", w[0], loc))
                continue
            if w[0] == "COPY":
                self.copy(row, chain, includes)
            elif w[0] in ("FD", "SD"):
                self.groups.clear()
            elif (
                w[0].isdigit()
                and len(w) > 1
                and WORD.fullmatch(w[1])
                and w[1] not in {"PIC", "PICTURE", "VALUE", "USAGE", "OCCURS", "REDEFINES"}
                and not w[1].isdigit()
                and (1 <= int(w[0]) <= 49 or int(w[0]) in (77, 88))
            ):
                self.declare(row, includes)
            else:
                self.program.diagnostics.append(Diagnostic("unsupported_declaration", w[0], loc))

    def copy(self, row: list[Token], chain: tuple[Path, ...], includes: tuple[Evidence, ...]):
        w = words(row)
        loc = span(row)
        match = RE_COPY_STMT.fullmatch(" ".join(w) + ".")
        name = w[1].strip("'\"").upper() if len(w) > 1 else ""
        options = self.books.get(name, [])
        if len(w) != 2 or not (match or w[1][0] in "'\""):
            code = "unsupported_copy"
        elif len(options) != 1:
            code = "ambiguous_copy" if options else "missing_copy"
        elif options[0] in chain:
            code = "recursive_copy"
        else:
            path = options[0]
            if path not in self.cache:
                self.cache[path] = lex(
                    path, path.relative_to(self.root).as_posix(), self.fmt, self.issues
                )
            self.declarations(self.cache[path], (*chain, path), (*includes, loc))
            return
        self.program.diagnostics.append(Diagnostic(code, " ".join(w), loc))

    def declare(self, row: list[Token], includes: tuple[Evidence, ...]):
        w = words(row)
        level, name = int(w[0]), w[1]
        loc = span(row)
        if level in (1, 77):
            self.groups.clear()
        while self.groups and self.groups[-1].level >= level:
            self.groups.pop()
        parent = self.groups[-1] if self.groups else None
        text = _clauses(row[2:])
        masked = QUOTED.sub(lambda m: " " * len(m[0]), text)
        pic = RE_PIC.search(masked)
        usage = (
            re.search(r"\bUSAGE\s+(?:IS\s+)?([\w-]+)", masked)
            or RE_USAGE.search(masked)
            or re.search(r"\b(DISPLAY|INDEX|POINTER)\b", masked)
        )
        redef = RE_REDEFINES.search(masked)
        value = re.search(r"\bVALUES?\b(?:\s+(?:IS|ARE))?", masked)
        occurs = re.search(r"\bOCCURS\s+(.+?)(?=\s+(?:PIC|PICTURE|USAGE|VALUE|COMP)\b|$)", masked)
        value_text = None
        if value:
            after = re.search(
                r"\b(?:USAGE|PIC|PICTURE|REDEFINES|OCCURS|COMP(?:-\d)?|DISPLAY|BINARY)\b",
                masked[value.end() :],
            )
            value_text = text[value.end() :][: after.start() if after else None].strip()
        if (
            (("PIC" in w or "PICTURE" in w) and not pic)
            or ("REDEFINES" in w and not redef)
            or ("OCCURS" in w and not occurs)
            or ("USAGE" in w and not usage)
            or value_text == ""
            or "<INVALID>" in w
            or (level not in (1, 77) and not parent)
        ):
            self.program.diagnostics.append(Diagnostic("partial_declaration", text, loc))
        sym = Symbol(
            f"{self.program.id}:{self.storage}:{len(self.program.symbols)}:{name}",
            self.program.name,
            self.storage,
            name,
            level,
            loc,
            parent.id if parent else None,
            (name, *(parent.qualified if parent else ())),
            pic[1] if pic else None,
            usage[1] if usage else None,
            value_text,
            redef[1] if redef else None,
            occurs[1].strip() if occurs else None,
            includes,
            external="EXTERNAL" in w[2:] or bool(parent and parent.external),
            justified=bool({"JUST", "JUSTIFIED"}.intersection(w[2:])),
        )
        self.program.symbols.append(sym)
        if name != "FILLER":
            self.index[name].append(sym)
        if level != 88:
            self.groups.append(sym)
