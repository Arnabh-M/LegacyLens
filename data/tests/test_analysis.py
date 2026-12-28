"""Purpose-built source snippets only. No COBOL compiler or database required."""

from pathlib import Path

import pytest

from parser.analysis import analyze, summary
from parser.cobol_parser import NODE_HEADERS, REL_HEADERS, parse_directory

DECL = "01 A PIC 9. 01 B PIC 9. 01 C PIC 9."


def source(body, declarations=DECL):
    return (
        "IDENTIFICATION DIVISION.\nPROGRAM-ID. Unit.\nDATA DIVISION.\n"
        f"WORKING-STORAGE SECTION.\n{declarations}\nPROCEDURE DIVISION.\n{body}\n"
    )


def inspect(tmp_path, body, declarations=DECL):
    file = tmp_path / "unit.cob"
    file.write_text(source(body, declarations))
    return analyze(file).programs[0]


def statements(p, kind):
    return [s for s in p.statements if s.kind == kind]


@pytest.mark.parametrize(
    ("body", "reads", "writes"),
    [
        ("MOVE A TO B", "A", "B"),
        ("MOVE A TO B C", "A", "B C"),
        ("MOVE 'Prog1' TO C", "", "C"),
        ("MOVE -2.5 TO C", "", "C"),
        ("COMPUTE C = A + B", "A B", "C"),
        ("COMPUTE C = (A + 2) * B", "A B", "C"),
        ("ADD A TO B", "A B", "B"),
        ("SUBTRACT A FROM B", "A B", "B"),
        ("ADD A TO B GIVING C", "A B", "C"),
        ("ADD A B GIVING C", "A B", "C"),
        ("SUBTRACT A FROM B GIVING C", "A B", "C"),
    ],
)
def test_operands(tmp_path, body, reads, writes):
    p = inspect(tmp_path, body + ".")
    s = statements(p, body.split()[0])[0]
    assert not s.partial
    assert [o.value for o in s.reads] == reads.split()
    assert [o.value for o in s.writes] == writes.split()
    assert all(x.symbol for x in s.reads + s.writes)
    if not reads:
        assert s.literals[0].value in ("Prog1", "-2.5")
    if s.kind == "COMPUTE":
        assert "+" in s.expression


def test_free_source(tmp_path):
    p = inspect(
        tmp_path,
        """work section. inner-p.
*> call 'bad'.
move 'It''s *> MOVE. CALL' to
 b move a to c. *> ADD A TO C.
if a = 1
evaluate b when 2 perform inner-p end-perform
end-evaluate else move b to a end-if.""",
    )
    first, second, last = statements(p, "MOVE")
    assert (first.section, first.paragraph) == ("WORK", "INNER-P")
    assert first.program == "UNIT"
    assert first.literals[0].value == "It's *> MOVE. CALL"
    assert (first.evidence.file, first.evidence.startLine, first.evidence.endLine) == (
        "unit.cob",
        9,
        10,
    )
    assert (second.evidence.startLine, second.evidence.startColumn) == (10, 4)
    assert not statements(p, "CALL") and not statements(p, "ADD")
    assert last.writes[0].value == "A"
    assert [s.kind for s in p.statements if s.kind != "MOVE"] == [
        "PROCEDURE DIVISION",
        "SECTION",
        "PERIOD",
        "PARAGRAPH",
        "PERIOD",
        "PERIOD",
        "IF",
        "EVALUATE",
        "WHEN",
        "PERFORM",
        "END-PERFORM",
        "END-EVALUATE",
        "ELSE",
        "END-IF",
        "PERIOD",
    ]


def test_fixed_source(tmp_path):
    f = tmp_path / "x.cbl"
    f.write_text(
        """000001 IDENTIFICATION DIVISION.
000002 PROGRAM-ID. T.
000003 DATA DIVISION. WORKING-STORAGE SECTION.
000004 01 WS-TEXT PIC X(12).
000005 PROCEDURE DIVISION.
000006*MOVE 'BAD' TO WS-TEXT.
000007/CALL 'BAD'.
000008 MOVE "Ab
000009-    "Cd" TO WS-
000010-    TEXT.
"""
        + "000011 MOVE 1 TO WS-TEXT.".ljust(72)
        + "CALL 'X'.\n"
    )
    result = analyze(f)
    assert not result.diagnostics
    p = result.programs[0]
    a, b = statements(p, "MOVE")
    assert a.literals[0].value == "AbCd"
    assert a.writes[0].symbol == b.writes[0].symbol == p.symbols[0].id
    assert (a.evidence.startLine, a.evidence.endLine) == (8, 10)
    assert not statements(p, "CALL")


@pytest.mark.parametrize("tail", ["-    missing-quote TO A.", "     MOVE 1 TO A."])
def test_broken_continuation(tmp_path, tail):
    f = tmp_path / "x.cbl"
    f.write_text(
        "000001 PROGRAM-ID. T. PROCEDURE DIVISION.\n000002 MOVE 'BAD\n000003"
        + tail
        + "\n000004 CALL 'OK'."
    )
    result = analyze(f)
    assert result.diagnostics[0].code == "bad_continuation"
    assert statements(result.programs[0], "CALL")[0].target.value == "OK"


def test_scope_and_clauses(tmp_path):
    (tmp_path / "payload.cpy").write_text(
        "05 ITEM-X PIC X(3) VALUE 'AbC'.\n88 ACCEPTED VALUE 'ABC'."
    )
    p = inspect(
        tmp_path,
        "MOVE ITEM-X TO OTHER. MOVE ITEM-X IN REC TO ITEM-X OF ALT. "
        "MOVE UNKNOWN-X TO OTHER. MOVE ACCEPTED TO OTHER.",
        """01 REC.
COPY PAYLOAD.
01 ALT REDEFINES REC.
 05 ITEM-X PIC 9(3) USAGE IS COMP-3 OCCURS 2 TIMES.
local-storage section. 77 OTHER PIC 99.
linkage section. 01 PARAM PIC X.
file section. FD INFILE. 01 INREC PIC X.""",
    )
    rec, item, flag, alt, shadow, other, param, inrec = p.symbols
    assert item.qualified == ("ITEM-X", "REC") and item.parent == rec.id
    assert item.includes[0].startLine == 6
    assert (item.evidence.file, item.evidence.startLine) == ("payload.cpy", 1)
    assert item.pic == "X(3)" and item.value == "'AbC'"
    assert flag.parent == item.id and not flag.is_storage
    assert alt.redefines == "REC" and shadow.occurs == "2 TIMES" and shadow.usage == "COMP-3"
    assert [x.storage for x in (rec, other, param, inrec)] == [
        "WORKING-STORAGE",
        "LOCAL-STORAGE",
        "LINKAGE",
        "FILE",
    ]
    ambiguous, qualified, unknown, cond = statements(p, "MOVE")
    assert ambiguous.reads[0].status == "ambiguous"
    assert ambiguous.reads[0].candidates == (item.id, shadow.id)
    assert qualified.reads[0].symbol == item.id and qualified.writes[0].symbol == shadow.id
    assert unknown.reads[0].status == "unresolved" and unknown.partial
    assert cond.diagnostics[0].code == "condition_name" and not cond.reads[0].symbol


def test_multiple_programs(tmp_path):
    f = tmp_path / "collection.cbl"
    f.write_text(
        source("MOVE A TO B. END PROGRAM UNIT.")
        + source("MOVE A TO B.", "01 A PIC XX.").replace("Unit.", "Second.")
    )
    a, b = analyze(tmp_path).programs
    assert a.symbols[0].id != b.symbols[0].id
    assert statements(b, "MOVE")[0].writes[0].status == "unresolved"
    assert analyze(f) == analyze(tmp_path)


@pytest.mark.parametrize("kind", ["CALL", "CICS LINK", "CICS XCTL"])
@pytest.mark.parametrize("target", ["'Job1'", "A"])
def test_calls(tmp_path, kind, target):
    body = (
        f"CALL {target} USING BY REFERENCE B BY CONTENT C BY VALUE 2."
        if kind == "CALL"
        else f"EXEC {kind}\n PROGRAM({target}) COMMAREA(B) LENGTH(C) END-EXEC."
    )
    p = inspect(tmp_path, body)
    s = statements(p, kind)[0]
    assert not s.partial and s.target.value == target.strip("'")
    assert s.target.kind == ("variable" if target == "A" else "literal")
    assert [x.mode for x in s.arguments] == (
        ["REFERENCE", "CONTENT", "VALUE"] if kind == "CALL" else ["COMMAREA", "LENGTH"]
    )
    assert s.arguments[0].operand.symbol == p.symbols[1].id


@pytest.mark.parametrize(
    "bad",
    [
        "MOVE A(1:2) TO B",
        "MOVE A TO B(1)",
        "ADD CORRESPONDING A TO B",
        "SUBTRACT A FROM B ROUNDED",
        "COMPUTE B = FUNCTION LENGTH(A)",
        "DISPLAY 'CALL X MOVE A TO B'",
        "CALL A(1)",
        "EXEC SQL SELECT A FROM B END-EXEC",
        "MOVE A TO B OF",
        "MOVE A TO B + C",
        "EXEC CICS LINK PROGRAM(A(2)) END-EXEC",
    ],
)
def test_unsupported_statement_recovers(tmp_path, bad):
    p = inspect(tmp_path, bad + ". MOVE A TO C.")
    s = p.statements[1]
    assert s.partial and s.diagnostics[0].code == "unsupported_statement"
    assert not (s.reads or s.writes or s.target)
    assert statements(p, "MOVE")[-1].writes[0].value == "C"


def test_copy_diagnostics(tmp_path):
    (tmp_path / "x.cpy").write_text("COPY X.")
    (tmp_path / "z.cpy").write_text("01 Z1 PIC X.")
    (tmp_path / "z.dcl").write_text("01 Z2 PIC X.")
    p = inspect(
        tmp_path, "MOVE A TO B.", "COPY X. COPY Y. COPY Z. COPY X REPLACING ==A== BY ==B==."
    )
    assert [d.code for d in p.diagnostics] == [
        "recursive_copy",
        "missing_copy",
        "ambiguous_copy",
        "unsupported_copy",
    ]
    assert not p.symbols


def test_legacy_csv_contract(tmp_path: Path):
    root = tmp_path / "src"
    root.mkdir()
    (root / "p.cbl").write_text(source("MOVE A TO B."))
    before, after = tmp_path / "before", tmp_path / "after"
    parse_directory(root, before)
    result = analyze(root)
    assert summary(result)["statements"]["MOVE"] == 1
    parse_directory(root, after)
    headers = {f"nodes_{key}.csv": cols for key, cols in NODE_HEADERS.items()}
    headers.update({f"rels_{key}.csv": cols for key, cols in REL_HEADERS.items()})
    assert {p.name for p in after.iterdir()} == headers.keys()
    for name, cols in headers.items():
        assert (before / name).read_bytes() == (after / name).read_bytes()
        assert (after / name).read_text().splitlines()[0].split(",") == cols


def test_source_format_directive_and_picture(tmp_path):
    f = tmp_path / "example.cbl"
    f.write_text(
        "       >>SOURCE FORMAT IS FREE\n"
        + source(
            "1000. MOVE 1.25 TO AMOUNT. COMPUTE AMOUNT = 2\n* 3.",
            "01 AMOUNT PIC 9(3).99 VALUE 1.25 USAGE IS DISPLAY.",
        )
    )
    p = analyze(f).programs[0]
    assert len(p.symbols) == 1
    amount = p.symbols[0]
    assert (amount.pic, amount.value, amount.usage) == ("9(3).99", "1.25", "DISPLAY")
    assert statements(p, "MOVE")[0].paragraph == "1000"
    assert statements(p, "COMPUTE")[0].expression == ("2", "*", "3")


def test_copy_scope_no_global_fallback(tmp_path):
    (tmp_path / "fields.cpy").write_text("05 INNER-VALUE PIC X.")
    (tmp_path / "outer.cpy").write_text("01 HDR. COPY FIELDS.")
    (tmp_path / "main.cbl").write_text(source("CALL INNER-VALUE.", "COPY OUTER."))
    (tmp_path / "other.cbl").write_text(source("CALL INNER-VALUE."))
    a = analyze(tmp_path)
    first, second = a.programs
    assert first.id != second.id
    assert len(first.symbols[1].includes) == 2
    assert statements(first, "CALL")[0].target.symbol == first.symbols[1].id
    assert statements(second, "CALL")[0].target.status == "unresolved"
    assert summary(a)["targets"]["CALL variable"] == 2


def test_unresolved_call_is_never_propagated(tmp_path):
    p = inspect(tmp_path, "MOVE 'FOO' TO A CALL A USING B C END-CALL.")
    call = statements(p, "CALL")[0]
    assert call.target.kind == "variable" and call.target.value == "A"
    assert [a.mode for a in call.arguments] == ["REFERENCE", "REFERENCE"]
    assert call.reads == [call.target] and not call.writes


def test_bad_declarations(tmp_path):
    p = inspect(tmp_path, "MOVE PIC TO MISSING.", "01 PIC X. 01 INVALID-X OCCURS.")
    assert [x.name for x in p.symbols] == ["INVALID-X"]
    assert [d.code for d in p.diagnostics] == ["unsupported_declaration", "partial_declaration"]


def test_opaque_sql_and_recovery(tmp_path):
    p = inspect(tmp_path, "EXEC SQL SELECT T.MOVE FROM T END-EXEC MOVE A TO B.")
    assert statements(p, "EXEC")[0].partial
    assert len(statements(p, "MOVE")) == 1
    assert not statements(p, "MOVE")[0].partial
