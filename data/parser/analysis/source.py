"""Lex physical source without losing inclusive one-based coordinates."""

import re
from dataclasses import dataclass
from pathlib import Path

from .model import Diagnostic, Evidence

WORD = re.compile(r"[A-Z0-9]+(?:-[A-Z0-9]+)*")
QUOTED = re.compile(r"""'(?:''|[^'])*'""" + "|" + r'"(?:""|[^"])*"')
TOKEN = re.compile(
    QUOTED.pattern + r"|[0-9]+\.[0-9]+|"
    r"[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*|\*\*|[^\s]"
)
DIRECTIVE = re.compile(r">>\s*SOURCE\s+(?:FORMAT\s+)?(?:IS\s+)?(FREE|FIXED)", re.I)


@dataclass(frozen=True)
class Token:
    text: str
    loc: Evidence
    period: bool = False


def span(tokens: list[Token]) -> Evidence:
    a, b = tokens[0].loc, tokens[-1].loc
    return Evidence(a.file, a.startLine, b.endLine, a.startColumn, b.endColumn)


def words(tokens: list[Token]) -> list[str]:
    return [t.text for t in tokens]


def sentences(tokens: list[Token]):
    start = 0
    for i, t in enumerate(tokens):
        if t.period:
            yield tokens[start:i], t
            start = i + 1
    if start < len(tokens):
        yield tokens[start:], None


def _content(line: str, quote: str) -> tuple[str, str]:
    i = 0
    while i < len(line):
        if quote:
            if line[i] == quote:
                if line[i + 1 : i + 2] == quote:
                    i += 1
                else:
                    quote = ""
        elif line.startswith("*>", i):
            return line[:i], ""
        elif line[i] in "'\"":
            quote = line[i]
        i += 1
    return line, quote


def lex(path: Path, name: str, fmt: str, issues: list[Diagnostic]) -> list[Token]:
    lines = path.read_text(encoding="utf-8-sig", errors="replace").splitlines()
    if fmt not in {"auto", "free", "fixed"}:
        raise ValueError(fmt)
    if fmt == "auto":
        first = next((x for x in lines if x.strip() and not x.lstrip().startswith("*")), "")
        fmt = "fixed" if re.match(r"^[ 0-9]{6}[ */Dd-]", first) else "free"
    result = []
    buf = quote = ""
    pos: list[tuple[int, int]] = []

    def flush():
        if not buf:
            return
        if quote:
            loc = Evidence(name, pos[0][0], pos[-1][0], pos[0][1], pos[-1][1])
            issues.append(Diagnostic("bad_continuation", "Unclosed literal", loc))
            result.append(Token("<INVALID>", loc))
            return
        for match in TOKEN.finditer(buf):
            a, b = pos[match.start()], pos[match.end() - 1]
            raw = match.group()
            text = raw if raw[0] in "'\"" else raw.upper()
            # Decimal-editing pictures and embedded SQL can contain non-terminal dots.
            period = raw == "." and (match.end() == len(buf) or buf[match.end()].isspace())
            result.append(Token(text, Evidence(name, a[0], b[0], a[1], b[1]), period))

    for n, line in enumerate(lines, 1):
        if not line.strip() or line.lstrip().startswith("*>"):
            continue
        fixed = fmt == "fixed"
        offset = 7 if fixed else 0
        indicator = line[6:7] if fixed else " "
        if fixed and indicator in ("*", "/"):
            continue
        part = line[offset:72] if fixed else line
        directive = DIRECTIVE.match(part.strip()) or DIRECTIVE.match(line.strip())
        if directive:
            fmt = directive[1].lower()
            continue
        if not part.strip() and not quote and indicator != "-":
            continue
        loc = Evidence(name, n, n, 1, max(1, len(line)))
        if indicator != "-":
            flush()
            buf, pos, quote = "", [], ""
        else:
            offset += len(part) - len(part.lstrip())
            part = part.lstrip()
            if (
                not buf
                or not part
                or (quote and not part.startswith(quote))
                or (not quote and not (buf[-1].isalnum() or buf[-1] == "-"))
            ):
                issues.append(Diagnostic("bad_continuation", line, loc))
                result.append(Token("<INVALID>", loc))
                buf, pos, quote = "", [], ""
                continue
            if quote:
                part, offset = part[1:], offset + 1
        # Some sources use tabs for indentation. Only accept them when expanding
        # tabs cannot move code into the identification area or change the indicator.
        ambiguous_tab = (
            fixed
            and "\t" in line
            and (not line[:7].isspace() or len(line.rstrip().expandtabs()) > 72)
        )
        if indicator not in (" ", "-") or "\ufffd" in part or ambiguous_tab:
            issues.append(Diagnostic("unsupported_line", line, loc))
            result.append(Token("<INVALID>", loc))
            buf, pos, quote = "", [], ""
            continue
        part, quote = _content(part, quote)
        if not quote:
            part = part.rstrip()
        buf += part
        pos.extend((n, offset + i + 1) for i in range(len(part)))
    flush()
    return result
