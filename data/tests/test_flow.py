"""Core flow semantics, independent of CardDemo and Neo4j."""

import pytest

from parser.analysis import analyze
from parser.analysis.engine import evaluate
from parser.analysis.lineage import Lineage

DECL = "01 A PIC X(8). 01 B PIC X(8). 01 C PIC X(8). 01 FLAG PIC X."


def run(root, body, decl=DECL):
    for name in ("ONE", "TWO"):
        (root / f"{name}.cbl").write_text(f"PROGRAM-ID. {name}. PROCEDURE DIVISION. GOBACK.")
    (root / "main.cbl").write_text(
        f"PROGRAM-ID. MAIN.\nDATA DIVISION. WORKING-STORAGE SECTION.\n{decl}\n"
        f"PROCEDURE DIVISION.\nSTART-HERE.\n{body}\n"
    )
    return evaluate(analyze(root))


def symbol(r, name):
    return next(x.id for x in r.symbols.values() if x.name == name)


def values(c):
    return {x.value for x in c.reaching.candidates}


@pytest.mark.parametrize(
    ("body", "pairs"),
    [
        ("MOVE A TO B C.", ["AB", "AC"]),
        ("COMPUTE C = A + B.", ["AC", "BC"]),
        ("ADD A TO B.", ["AB", "BB"]),
        ("SUBTRACT A FROM B.", ["AB", "BB"]),
        ("ADD A TO B GIVING C.", ["AC", "BC"]),
        ("SUBTRACT A FROM B GIVING C.", ["AC", "BC"]),
    ],
)
def test_flows(tmp_path, body, pairs):
    r = run(tmp_path, body)
    assert [f.source_name + f.target_name for f in r.flows] == pairs
    for f in r.flows:
        assert f.site.evidence.startLine == 6
        assert f.site.evidence.file == "main.cbl"
        assert f.site.paragraph == "START-HERE"
        assert f.target_definition in r.definitions


def test_both_directions_and_literal_origins(tmp_path):
    r = run(tmp_path, "MOVE 'ONE' TO A.\nMOVE A TO B.\nMOVE B TO C. CALL C.")
    g = Lineage(r)
    a, c = symbol(r, "A"), symbol(r, "C")
    down, up = g.trace(a), g.trace(c, "up")
    assert down.paths[-1] == up.paths[-1]
    assert down.paths[-1].status == "definition-consistent"
    assert len(g.trace(a, depth=1).paths) == 1
    assert g.trace(a, limit=1).truncated
    call = r.calls[0]
    assert call.target == "ONE" and call.confidence == "inferred"
    assert len(call.reaching.candidates[0].origins) == 3
    assert call.reaching.definitions == (r.flows[-1].target_definition,)
    assert r.uses[call.site.id][c] == call.reaching


def test_kill_and_duplicate_evidence(tmp_path):
    r = run(tmp_path, "MOVE A TO B. MOVE A TO B. MOVE FLAG TO B. MOVE B TO C.")
    g = Lineage(r)
    assert len(g.pairs[symbol(r, "A"), symbol(r, "B")]) == 2
    assert all(len(p.steps) == 1 for p in g.trace(symbol(r, "A")).paths)
    assert [f.source_name for f in g.trace(symbol(r, "C"), "up").paths[-1].steps] == ["FLAG", "B"]


@pytest.mark.parametrize(
    ("body", "expected"),
    [
        ("MOVE 'ONE' TO A. MOVE 'TWO' TO A.", {"TWO"}),
        ("IF FLAG MOVE 'ONE' TO A ELSE MOVE 'TWO' TO A END-IF.", {"ONE", "TWO"}),
        ("MOVE 'ONE' TO A IF FLAG MOVE 'TWO' TO A END-IF.", {"ONE", "TWO"}),
        (
            "IF FLAG IF B MOVE 'ONE' TO A ELSE MOVE 'TWO' TO A END-IF ELSE MOVE 'ONE' TO A END-IF.",
            {"ONE", "TWO"},
        ),
        (
            "EVALUATE FLAG WHEN 1 MOVE 'ONE' TO A WHEN OTHER MOVE 'TWO' TO A END-EVALUATE.",
            {"ONE", "TWO"},
        ),
        ("MOVE 'ONE' TO A PERFORM UNTIL FLAG MOVE 'TWO' TO A END-PERFORM.", {"ONE", "TWO"}),
        ("IF FLAG MOVE 'ONE' TO A ELSE GOBACK END-IF.", {"ONE"}),
        ("IF FLAG MOVE 'ONE' TO A ELSE STOP RUN END-IF.", {"ONE"}),
        ("IF FLAG EXIT PROGRAM ELSE MOVE 'TWO' TO A END-IF.", {"TWO"}),
    ],
)
def test_paths(tmp_path, body, expected):
    c = run(tmp_path, body + " CALL A.").calls[0]
    assert values(c) == expected and not c.incomplete
    assert (c.status == "resolved") == (len(expected) == 1)
    assert all(x.origins for x in c.reaching.candidates)


def test_no_fall_through_between_arms(tmp_path):
    r = run(tmp_path, "IF FLAG MOVE A TO B ELSE MOVE B TO C END-IF.")
    assert not list(Lineage(r).two_steps())


def test_incomplete(tmp_path):
    c = run(tmp_path, "IF FLAG MOVE 'ONE' TO A ELSE MOVE B TO A END-IF CALL A.").calls[0]
    assert values(c) == {"ONE"} and c.incomplete and c.status == "unresolved"


@pytest.mark.parametrize(
    "boundary",
    [
        "ACCEPT A.",
        "PERFORM SOME-PARA THRU LAST-PARA.",
        "CALL 'ONE' USING A.",
        "EXEC CICS LINK PROGRAM('ONE') COMMAREA(A) END-EXEC.",
        "GO TO P DEPENDING ON B.",
        "MOVE B(1) TO A.",
    ],
)
def test_barrier(tmp_path, boundary):
    r = run(tmp_path, "MOVE 'ONE' TO A. " + boundary + " CALL A.")
    assert r.boundaries and r.calls[0].incomplete and not r.calls[0].target


def test_external(tmp_path):
    c = run(tmp_path, "MOVE 'MISSING' TO A. CALL A.").calls[0]
    assert c.status == "external" and not c.target and values(c) == {"MISSING"}


def test_cics(tmp_path):
    r = run(
        tmp_path,
        "MOVE 'ONE' TO A. EXEC CICS LINK PROGRAM(A) END-EXEC. "
        "EXEC CICS XCTL PROGRAM(A) END-EXEC. MOVE A TO B.",
    )
    assert [c.target for c in r.calls] == ["ONE", "ONE"] and not r.flows


def test_scoping(tmp_path):
    (tmp_path / "other.cbl").write_text(
        "PROGRAM-ID. OTHER. DATA DIVISION. "
        "WORKING-STORAGE SECTION. " + DECL + " PROCEDURE DIVISION. MOVE A TO B."
    )
    r = run(tmp_path, "MOVE A TO B.")
    assert len(Lineage(r).pairs) == 2
    assert len(Lineage(r).trace(r.flows[0].source).paths) == 1


def test_ambiguous(tmp_path):
    r = run(
        tmp_path,
        "MOVE X1 TO B. MOVE MISSING TO B.",
        "01 R1. 05 X1 PIC X. 01 R2. 05 X1 PIC X. 01 B PIC X.",
    )
    assert not r.flows and r.boundaries


def test_cycle(tmp_path):
    r = run(
        tmp_path, "MOVE 'ONE' TO A PERFORM UNTIL FLAG MOVE A TO B MOVE B TO A END-PERFORM CALL A."
    )
    assert r.calls[0].target == "ONE"
    assert len(Lineage(r).trace(symbol(r, "A"), depth=100).paths) == 2


@pytest.mark.parametrize(
    ("src", "dst", "unit"),
    [
        ("X(12)", "X(10)", "characters"),
        ("9(12)", "9(10)", "digits"),
        ("XXX", "XX", "characters"),
        ("9(12) COMP-3", "9(10)", None),
        ("9(12)", "X(10)", None),
        ("S9(8)V99", "9(4)", None),
    ],
)
def test_capacity(tmp_path, src, dst, unit):
    r = run(tmp_path, "MOVE A TO B.", f"01 A PIC {src}. 01 B PIC {dst}.")
    if unit:
        assert r.findings[0].unit == unit
        assert r.findings[0].source_capacity > r.findings[0].target_capacity
    else:
        assert not r.findings and r.capacity_skips


def test_value_lifetime(tmp_path):
    r = run(
        tmp_path,
        "CALL A. CALL B.",
        "01 A PIC X(8) VALUE 'ONE'. LOCAL-STORAGE SECTION. 01 B PIC X(8) VALUE 'TWO'.",
    )
    assert values(r.calls[0]) == {"ONE"} and r.calls[0].incomplete
    assert r.calls[1].target == "TWO"


def test_widening(tmp_path):
    arms = " ".join(f"WHEN {i} MOVE 'P{i}' TO A" for i in range(22))
    c = run(tmp_path, f"EVALUATE FLAG {arms} END-EVALUATE CALL A.").calls[0]
    assert c.incomplete and "analysis limit exceeded" in c.reasons


def test_unknown_side_effect_bypass(tmp_path):
    r = run(tmp_path, "MOVE 'ONE' TO A IF FLAG ACCEPT A END-IF MOVE A TO B CALL B.")
    c = r.calls[0]
    assert c.incomplete and values(c) == {"ONE"} and not c.target
    trace = Lineage(r).trace(symbol(r, "B"), "up")
    assert r.boundaries[0].site.id in trace.boundaries
    assert any(d.literals == ("ONE",) for d in trace.definitions.values())


def test_redefines(tmp_path):
    r = run(
        tmp_path,
        "MOVE 'ONE' TO A MOVE 'TWO' TO B CALL A.",
        "01 A PIC X(8). 01 B REDEFINES A PIC X(8).",
    )
    assert r.calls[0].incomplete and not r.calls[0].target


def test_shared_storage(tmp_path):
    r = run(tmp_path, "MOVE 'ONE' TO A CALL 'EXT' CALL A.", "01 A EXTERNAL PIC X(8).")
    assert r.calls[0].incomplete


def test_immutable_argument(tmp_path):
    r = run(tmp_path, "MOVE 'ONE' TO A CALL 'EXT' USING BY CONTENT A CALL A.")
    assert r.calls[0].target == "ONE"


def test_multiline_evidence(tmp_path):
    r = run(tmp_path, "MOVE A\n TO B.\n COMPUTE C = B\n + A.")
    assert [(f.site.evidence.startLine, f.site.evidence.endLine) for f in r.flows] == [
        (6, 7),
        (8, 9),
        (8, 9),
    ]


def test_export(tmp_path, monkeypatch, capsys):
    import json

    from parser.analysis.__main__ import main

    r = run(tmp_path, "MOVE 'ONE' TO A MOVE A TO B CALL B.")
    out = tmp_path / "flow.json"
    args = ["analysis", str(tmp_path), "--trace", symbol(r, "B"), "--direction", "up"]
    monkeypatch.setattr("sys.argv", [*args, "--export", str(out)])
    main()
    assert json.loads(capsys.readouterr().out)["paths"][0]["steps"][0]["source_name"] == "A"
    exported = json.loads(out.read_text())
    assert exported["calls"][0]["target"] == "ONE"
    assert exported["flows"][0]["target_definition"] in exported["definitions"]
