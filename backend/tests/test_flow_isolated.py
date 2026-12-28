"""Opt-in Neo4j test. Use only with a disposable, EMPTY localhost test container."""

import os

import pytest

from app import flow
from scripts import enrich_flow as enrich


@pytest.mark.skipif(os.getenv("FLOW_EMPTY_TEST_DB") != "1", reason="requires isolated empty Neo4j")
def test_install_twice_and_preserve_expert():
    from loader import load

    assert os.environ["NEO4J_URI"] == "bolt://localhost:7687"
    driver, db = load.driver_from_env()
    with driver, driver.session(database=db) as session:
        # The entire fixture is uncommitted and rolled back, including on assertion failure.
        tx = session.begin_transaction()
        try:
            assert tx.run("MATCH (n) RETURN count(n)").single()[0] == 0
            _check(tx)
        finally:
            tx.rollback()


def _check(tx):
    from pathlib import Path
    from tempfile import TemporaryDirectory

    from parser.analysis import analyze
    from parser.analysis.engine import evaluate

    with TemporaryDirectory() as tmp:
        src = Path(tmp) / "fixture.cbl"
        src.write_text(
            "PROGRAM-ID. UNIT. DATA DIVISION. WORKING-STORAGE SECTION. "
            "01 A PIC X(8). 01 B PIC X(8). PROCEDURE DIVISION. "
            "MOVE A TO B. MOVE A TO B. CALL B."
        )
        r = evaluate(analyze(src, revision="isolated"))
    tx.run(
        """CREATE (:System {uid:$system,source:'carddemo'}),
        (p:Program {uid:'Program:UNIT',name:'UNIT',source_file:'fixture.cbl',loc:1}),
        (q:Program {uid:'Program:EXTERNAL',name:'EXTERNAL'}),
        (p)-[:CALLS {verified:true,verifyReason:'fixture',evidence:'fixture.cbl:1'}]->(q),
        (:Field {uid:'Field:A',name:'A',source_file:'fixture.cbl',startLine:1,copybook:'UNIT'})""",
        system=flow.SYSTEM,
    ).consume()
    programs = {"Program:UNIT": ("UNIT", "fixture.cbl", 1)}
    fields = {"Field:A": dict(uid="Field:A", raw="A", file="fixture.cbl", line=1, scope="UNIT")}
    snap = flow.Snapshot(r, flow.mapping(r, fields.values()), ["UNIT"])
    before = tx.run(flow.CALLS).data()
    for unchanged in (False, True):
        result = enrich.install(tx, snap, programs, fields, "fixture", True)
        assert result["unchanged"] is unchanged
        assert result["edges"] == 2 and result["symbols"] == 2
        count = tx.run("MATCH ()-[r:FLOWS_TO]->() RETURN count(distinct r.statementId)").single()
        assert count[0] == 2
        assert tx.run(flow.CALLS).data() == before
        assert tx.run("MATCH (n) WHERE NOT n:LLFlow RETURN count(n)").single()[0] == 4
        assert tx.run("MATCH ()-[r:CALLS]->() RETURN r.verifyReason").single()[0] == "fixture"
