"""Checks against the live, seeded Neo4j database (run `seed` first).

Skipped when Neo4j is unreachable or empty, so `pytest` still works without Docker.
"""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

import pytest
from neo4j import Driver
from neo4j.exceptions import ServiceUnavailable

from generator.generate import build
from loader import load


@pytest.fixture(scope="module")
def db() -> Iterator[tuple[Driver, str]]:
    try:
        drv, name = load.driver_from_env()
    except (ServiceUnavailable, OSError, ValueError) as exc:
        pytest.skip(f"Neo4j not reachable: {exc}")
    with drv.session(database=name) as s:
        if s.run("MATCH (p:Program) RETURN count(p) AS n").single()["n"] == 0:
            drv.close()
            pytest.skip("database is empty: run the seed first")
    yield drv, name
    drv.close()


def q(db: tuple[Driver, str], cypher: str, **params: Any) -> list[dict[str, Any]]:
    drv, name = db
    with drv.session(database=name) as s:
        return [r.data() for r in s.run(cypher, params)]


def one(db: tuple[Driver, str], cypher: str, **params: Any) -> Any:
    rows = q(db, cypher, **params)
    assert len(rows) == 1, rows
    return next(iter(rows[0].values()))


def test_loaded_counts_match_generator(db) -> None:
    expected = build(42).g.counts()
    for row in q(db, "MATCH (n) RETURN labels(n)[0] AS label, count(*) AS n"):
        assert expected[f"nodes:{row['label']}"] == row["n"], row
    for row in q(db, "MATCH ()-[r]->() WHERE type(r) <> 'DEPENDS_ON' "
                     "RETURN type(r) AS type, count(*) AS n"):
        assert expected[f"rels:{row['type']}"] == row["n"], row


def test_demo_story_via_cypher(db) -> None:
    """The BUILD_PLAN 11.2 summary line, computed the way the impact API will compute it."""
    params = {"field": "CUST-ACCT-NO", "copybook": "CUSTREC"}
    includers = one(db, "MATCH (:Copybook {name: $copybook})<-[:INCLUDES]-(p:Program) "
                        "RETURN collect(p.name) AS v", **params)
    users = one(db, "MATCH (:Field {name: $field})<-[:USES_FIELD]-(:Paragraph)"
                    "<-[:CONTAINS]-(p:Program) RETURN collect(DISTINCT p.name) AS v", **params)
    tables = one(db, "MATCH (:Field {name: $field})-[:MAPS_TO]->(:Column)<-[:HAS_COLUMN]-(t:Table) "
                     "RETURN collect(DISTINCT t.name) AS v", **params)
    rules = one(db, """
        MATCH (f:Field {name: $field})-[:MAPS_TO]->(:Column)<-[:HAS_COLUMN]-(t:Table)
        WITH f, collect(DISTINCT t) AS ts
        MATCH (r:BusinessRule)
        WHERE (r)-[:GOVERNS]->(f) OR any(t IN ts WHERE (r)-[:GOVERNS]->(t))
           OR (r)-[:IMPLEMENTED_IN]->(:Paragraph)-[:USES_FIELD]->(f)
        RETURN count(DISTINCT r) AS v""", **params)
    jobs = one(db, "MATCH (:Copybook {name: $copybook})<-[:INCLUDES]-(p:Program)<-[:RUNS]-(j:Job) "
                   "RETURN collect(DISTINCT j.name) AS v", **params)
    unresolved = one(db, "MATCH (:Copybook {name: $copybook})<-[:INCLUDES]-(:Program)"
                         "-[c:CALLS {confidence: 'unresolved'}]->(:Unknown) RETURN count(c) AS v",
                     **params)
    assert len(includers) == 30
    assert len(users) == 25 and set(users) <= set(includers)
    assert sorted(tables) == ["ACCT_BAL", "CUST_MASTER", "TXN_HIST"]
    assert rules == 6
    assert sorted(jobs) == ["DAILY-RECON", "EOM-STMT", "NIGHTLY-POST", "WEEKLY-CUST-SYNC"]
    assert unresolved == 2


def test_lncalc01_reaches_cust_master(db) -> None:
    hops = one(db, """
        MATCH path = (:Program {name: 'LNCALC01'})-[:CALLS*1..3]->(:Program)
                     -[:READS|WRITES]->(:Table {name: 'CUST_MASTER'})
        RETURN min(length(path)) AS v""")
    assert hops == 3


def test_every_relationship_has_confidence_and_evidence(db) -> None:
    missing = one(db, "MATCH ()-[r]->() WHERE NOT r.confidence IN ['certain', 'inferred', "
                      "'unresolved'] OR r.evidence IS NULL OR r.evidence = '' RETURN count(r)")
    assert missing == 0
    wrong = one(db, "MATCH ()-[c:CALLS {confidence: 'unresolved'}]->(x) WHERE NOT x:Unknown "
                    "RETURN count(c)")
    assert wrong == 0


def test_communities(db) -> None:
    n = one(db, "MATCH (p:Program) RETURN count(DISTINCT p.communityId) AS v")
    assert 15 <= n <= 30
    assert one(db, "MATCH (p:Program) RETURN max(p.communityId) AS v") == n - 1  # renumbered
    assert one(db, "MATCH (m:Module) WHERE m.communityId IS NULL RETURN count(m)") == 0
    assert one(db, "MATCH (s:System) RETURN s.communityMethod") in ("louvain", "module")


def test_depends_on_aggregates(db) -> None:
    rows = q(db, "MATCH (:Module)-[d:DEPENDS_ON]->(:Module) RETURN d.weight AS w, "
                 "d.certainCount + d.inferredCount + d.unresolvedCount AS parts")
    assert len(rows) > 50
    assert all(r["w"] == r["parts"] and r["w"] > 0 for r in rows)


def test_risk_scores(db) -> None:
    bad = one(db, """
        MATCH (p:Program)
        WITH p, p.riskFanIn + p.riskFanOut + p.riskDepth + p.riskRules + p.riskSharedWrites
                + p.riskUnresolved AS total
        WHERE p.riskScore IS NULL OR p.riskScore < 0 OR p.riskScore > 100
           OR p.riskScore <> toInteger(round(total))
           OR p.riskBand <> CASE WHEN p.riskScore >= 70 THEN 'high'
                                 WHEN p.riskScore >= 40 THEN 'medium' ELSE 'low' END
        RETURN count(p)""")
    assert bad == 0
    top = q(db, "MATCH (p:Program) RETURN p.name AS name, p.riskScore AS risk, p.fanIn AS fanIn "
                "ORDER BY p.riskScore DESC LIMIT 1")[0]
    assert top["name"] == "ACCTUPD" and top["risk"] >= 70
    assert one(db, "MATCH (p:Program) RETURN max(p.fanIn)") == top["fanIn"]
    assert one(db, "MATCH (p:Program) RETURN max(p.maxDepth)") <= 5


def test_fulltext_search(db) -> None:
    hits = q(db, "CALL db.index.fulltext.queryNodes('entityNames', $term) YIELD node, score "
                 "RETURN node.name AS name LIMIT 3", term="ACCTUPD")
    assert hits and hits[0]["name"] == "ACCTUPD"
