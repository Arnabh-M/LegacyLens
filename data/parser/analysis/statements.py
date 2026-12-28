"""Small statement grammars. Reject a bad operand list as a unit."""

import re

from .model import Argument, Diagnostic, Operand, Statement
from .source import WORD, Token, sentences, span, words
from .symbols import Scope

CONTROL = set(
    ["IF", "ELSE", "END-IF", "EVALUATE", "WHEN", "END-EVALUATE", "PERFORM", "END-PERFORM"]
)
DATA = set(["MOVE", "COMPUTE", "ADD", "SUBTRACT", "CALL"])
OTHER = set(
    [
        "ACCEPT",
        "ALTER",
        "CANCEL",
        "CLOSE",
        "CONTINUE",
        "DELETE",
        "DISPLAY",
        "DIVIDE",
        "ENTRY",
        "EXIT",
        "GOBACK",
        "GO",
        "INITIALIZE",
        "INSPECT",
        "MERGE",
        "MULTIPLY",
        "OPEN",
        "READ",
        "RELEASE",
        "RETURN",
        "REWRITE",
        "SEARCH",
        "SET",
        "SORT",
        "START",
        "STOP",
        "STRING",
        "UNSTRING",
        "WRITE",
        "COPY",
        "INITIALISE",
        "GENERATE",
        "INITIATE",
        "TERMINATE",
        "INVOKE",
        "XML",
        "JSON",
        "FREE",
        "ALLOCATE",
        "USE",
        "NEXT",
        "RESUME",
        "RAISE",
        "EXHIBIT",
        "ENABLE",
        "DISABLE",
        "RECEIVE",
        "SEND",
        "PURGE",
        "READY",
        "RESET",
        "TRANSFORM",
        "REPLACE",
        "SERVICE",
    ]
)
ENDS = {"END-" + k for k in DATA | OTHER}
VERBS = CONTROL | DATA | OTHER | ENDS | {"EXEC", "<INVALID>"}
FIGURATIVE = set(
    [
        "SPACE",
        "SPACES",
        "ZERO",
        "ZEROS",
        "ZEROES",
        "HIGH-VALUE",
        "HIGH-VALUES",
        "LOW-VALUE",
        "LOW-VALUES",
        "QUOTE",
        "QUOTES",
        "NULL",
        "NULLS",
    ]
)
RESERVED = VERBS | set(
    [
        "BY",
        "REFERENCE",
        "CONTENT",
        "VALUE",
        "GIVING",
        "FROM",
        "USING",
        "RETURNING",
        "TO",
        "IN",
        "OF",
        "INTO",
        "IS",
        "ROUNDED",
        "CORR",
        "CORRESPONDING",
        "FUNCTION",
        "ADDRESS",
        "LENGTH",
        "UPON",
        "SIZE",
        "ERROR",
        "ON",
        "EXCEPTION",
        "END",
        "NOT",
        "THEN",
        "AND",
        "OR",
        "ALSO",
        "ALL",
        "OMITTED",
        "TRUE",
        "FALSE",
        "WITH",
        "NO",
        "ADVANCING",
    ]
)


class Unsupported(Exception):
    pass


class Reader:
    def __init__(self, tokens: list[Token], scope: Scope, stmt: Statement):
        self.tokens = tokens
        self.w = words(tokens)
        self.scope, self.stmt = scope, stmt
        self.i = 1

    def peek(self):
        return self.w[self.i] if self.i < len(self.w) else ""

    def take(self, *allowed: str):
        s = self.peek()
        if not s or (allowed and s not in allowed):
            raise Unsupported(f"Expected {allowed}, got {s!r}")
        self.i += 1
        return s

    def operand(self, literal=True):
        start = self.i
        name = self.take()
        if name in ("+", "-") and re.fullmatch(r"\d+(?:\.\d+)?", self.peek()):
            name += self.take()
        if name[0] in "'\"" or name in FIGURATIVE or re.fullmatch(r"[+-]?\d+(?:\.\d+)?", name):
            if not literal:
                raise Unsupported("Literal destination")
            val = name[1:-1].replace(name[0] * 2, name[0]) if name[0] in "'\"" else name
            op = Operand("literal", val, span(self.tokens[start : self.i]), "literal")
            self.stmt.literals.append(op)
            return op
        names = [name]
        while self.peek() in ("IN", "OF"):
            self.take()
            names.append(self.take())
        if any(not WORD.fullmatch(n) or n in RESERVED or n.isdigit() for n in names):
            raise Unsupported("Unsupported operand: " + " ".join(names))
        if self.peek() == "(":
            raise Unsupported("Subscript or reference modification")
        return self.scope.resolve(names, span(self.tokens[start : self.i]), self.stmt.diagnostics)

    def operands(self, until="", literal=True):
        result = [self.operand(literal)]
        while self.peek() and self.peek() != until:
            if self.peek() == ",":
                self.take()
            result.append(self.operand(literal))
        return result

    def read(self, *ops: Operand):
        self.stmt.reads.extend(o for o in ops if o.kind == "variable")

    def compute(self):
        self.stmt.writes.append(self.operand(False))
        self.take("=")
        self.stmt.expression = tuple(self.w[self.i :])
        depth, want_value = 0, True
        while self.peek():
            if want_value:
                if self.peek() == "(":
                    depth += 1
                    self.take()
                    continue
                if self.peek() in ("+", "-"):
                    self.take()
                self.read(self.operand())
                want_value = False
            elif depth and self.peek() == ")":
                self.take()
                depth -= 1
            else:
                self.take("+", "-", "*", "/", "**")
                want_value = True
        if depth or want_value:
            raise Unsupported("Incomplete arithmetic expression")

    def arithmetic(self):
        sep = "TO" if self.w[0] == "ADD" else "FROM"
        giving = "GIVING" in self.w
        if giving and sep not in self.w and sep == "TO":
            self.read(*self.operands("GIVING"))
        else:
            self.read(*self.operands(sep))
            self.take(sep)
            if giving:
                self.read(self.operand())
            else:
                self.stmt.writes = self.operands(literal=False)
                self.read(*self.stmt.writes)
        if giving:
            self.take("GIVING")
            self.stmt.writes = self.operands(literal=False)
        self.stmt.expression = tuple(self.w)

    def call(self):
        self.stmt.target = self.operand()
        self.read(self.stmt.target)
        if not self.peek():
            return
        self.take("USING")
        mode = "REFERENCE"
        while True:
            if self.peek() == "BY":
                self.take()
                mode = self.take("CONTENT", "REFERENCE", "VALUE")
            self.stmt.arguments.append(Argument(self.operand(), mode))
            if not self.peek():
                break
            if self.peek() == ",":
                self.take()

    def cics(self):
        self.take("CICS")
        self.take("LINK", "XCTL")
        seen = set()
        while self.peek() != "END-EXEC":
            if self.peek() == "NOHANDLE":
                self.take()
                continue
            option = self.take("PROGRAM", "COMMAREA", "LENGTH", "CHANNEL", "SYSID", "RESP", "RESP2")
            if option in seen:
                raise Unsupported("Duplicate CICS option")
            seen.add(option)
            self.take("(")
            op = self.operand(option not in ("RESP", "RESP2", "COMMAREA"))
            self.take(")")
            if option == "PROGRAM":
                self.stmt.target = op
                self.read(op)
            else:
                self.stmt.arguments.append(Argument(op, option))
        self.take("END-EXEC")
        if not self.stmt.target:
            raise Unsupported("Missing PROGRAM")

    def parse(self):
        kind = self.w[0]
        if kind == "MOVE":
            self.read(self.operand())
            self.take("TO")
            self.stmt.writes = self.operands(literal=False)
        elif kind == "COMPUTE":
            self.compute()
        elif kind in ("ADD", "SUBTRACT"):
            self.arithmetic()
        elif kind == "CALL":
            self.call()
        elif self.stmt.kind.startswith("CICS "):
            self.cics()
        else:
            raise Unsupported(kind)
        if self.peek():
            raise Unsupported(self.peek())


def chunks(row: list[Token]):
    w = words(row)
    i = 0
    while i < len(w):
        start = i
        i += 1
        if w[start] == "EXEC":
            i = w.index("END-EXEC", i) + 1 if "END-EXEC" in w[i:] else len(w)
        elif w[start] == "COPY":
            i = len(w)
        else:
            while i < len(w) and w[i] not in VERBS:
                i += 1
        yield row[start:i]


def extract(scope: Scope, tokens: list[Token]):
    section = paragraph = None
    program = scope.program

    def emit(kind: str, data: list[Token]):
        stmt = Statement(kind, program.name, section, paragraph, span(data), " ".join(words(data)))
        program.statements.append(stmt)
        return stmt

    for row, period in sentences(tokens):
        w = words(row)
        if w and WORD.fullmatch(w[0]) and w[0] not in VERBS and period:
            if w[1:] == ["SECTION"]:
                section, paragraph = w[0], None
                emit("SECTION", row)
                row = []
            elif len(w) == 1:
                paragraph = w[0]
                emit("PARAGRAPH", row)
                row = []
        for group in chunks(row):
            w = words(group)
            kind = w[0]
            if w[:2] == ["EXEC", "CICS"] and w[2:3] in (["LINK"], ["XCTL"]):
                kind = "CICS " + w[2]
            stmt = emit(kind, group)
            if kind in CONTROL or kind in ENDS:
                continue
            try:
                Reader(group, scope, stmt).parse()
            except Unsupported as exc:
                # Never publish speculative reads from a rejected grammar.
                stmt.reads.clear()
                stmt.writes.clear()
                stmt.literals.clear()
                stmt.arguments.clear()
                stmt.expression = ()
                stmt.target = None
                stmt.diagnostics = [Diagnostic("unsupported_statement", str(exc), stmt.evidence)]
            stmt.partial = bool(stmt.diagnostics)
        if period:
            emit("PERIOD", [period])
