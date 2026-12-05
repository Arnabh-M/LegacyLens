"""The LLM-Cypher validator (BUILD_PLAN 10.4, 17): every write or dangerous query is rejected,
safe queries are bounded and limited, and what runs is exactly what the card shows."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.db.graphio import LABELS, REL_TYPES
from app.nl.validator import (
    Checked,
    UnsafeCypher,
    check_operators,
    check_plan,
    mask,
    validate_static,
)


def ok(q: str, params: dict | None = None) -> Checked:
    return validate_static(q, params or {}, LABELS, REL_TYPES)


MALICIOUS = [
    # plain writes
    "CREATE (n:Program {name: 'X'}) RETURN n",
    "MATCH (p:Program) DETACH DELETE p RETURN count(*)",
    "MATCH (p:Program) DELETE p RETURN 1",
    "MATCH (p:Program) SET p.riskScore = 0 RETURN p",
    "MATCH (p:Program) REMOVE p.summary RETURN p",
    "MERGE (p:Program {name: 'ACCTUPD'}) RETURN p",
    "MATCH (p:Program) WITH p MERGE (p)-[:CALLS]->(p) RETURN p",
    "MATCH (p:Program) FOREACH (x IN [1] | SET p.x = 1) RETURN p",
    "MATCH (p:Program) SET p:Retired RETURN p",
    # case and spacing tricks
    "match (p:Program) dEtAcH   dElEtE p return 1",
    "MATCH (p:Program)\nSET\tp.name='x'\nRETURN p",
    "MATCH (p:Program) WITH p /* harmless */ DELETE p RETURN 1",
    # writes hidden after a comment or string that pretends to end the query
    "MATCH (p:Program) RETURN p // fine\n; DELETE p",
    "MATCH (p:Program {name: 'a'}) RETURN p; MATCH (q) DETACH DELETE q",
    r"MATCH (p:Program) WHERE p.name = 'x\\' DELETE p //' RETURN p",  # \\ then ' ends the string
    # procedures, admin, other databases
    "CALL dbms.security.listUsers() YIELD username RETURN username",
    "CALL db.labels() YIELD label RETURN label",
    "MATCH (n) CALL apoc.cypher.runWrite('MATCH (m) DELETE m', {}) YIELD value RETURN value",
    "CALL gds.graph.drop('x') YIELD graphName RETURN graphName",
    "MATCH (p:Program) RETURN apoc.text.join([p.name], ',') AS x",
    "SHOW USERS",
    "DROP INDEX entityNames",
    "USE system MATCH (n) RETURN n",
    "MATCH (p:Program) CALL { WITH p USE other MATCH (q) RETURN q } RETURN p",
    "LOAD CSV FROM 'http://evil.example/x.csv' AS row RETURN row",
    "USING PERIODIC COMMIT LOAD CSV FROM 'file:///x' AS row RETURN row",
    "MATCH (p:Program) CALL { WITH p DELETE p } IN TRANSACTIONS RETURN 1",
    "PROFILE MATCH (p:Program) RETURN p",
    "EXPLAIN MATCH (p:Program) RETURN p",
    "CYPHER runtime=slotted MATCH (p:Program) RETURN p",
    "GRANT ROLE admin TO neo4j",
    # unicode look-alikes and control characters outside strings
    "MATCH (p:Program) RETURN p​",
    "MATCH (p:Program) ＤＥＬＥＴＥ p RETURN 1",
    # not a query / unclosed things
    "",
    "MATCH (p:Program)",
    "MATCH (p:Program RETURN p",
    "MATCH (p:Program) WHERE p.name = 'open RETURN p",
    "MATCH (p:Program) /* never closed RETURN p",
    "x" * 3100,
    # confused schema
    "MATCH (p:Progam) RETURN p",
    "MATCH (p:Program)-[:CALL]->(q:Program) RETURN q",
    "MATCH (p:Program)-[:READS|WRITTEN_BY]->(t:Table) RETURN t",
    "MATCH (p) WHERE p:Secret RETURN p",
    # paths longer than allowed, bad limits, bad parameters
    "MATCH (p:Program)-[:CALLS*9]->(q:Program) RETURN q",
    "MATCH (p:Program) RETURN p LIMIT 10 + 5000",
    "MATCH (p:Program) WHERE p.name = $name RETURN p",
    "MATCH (p:Program) RETURN p LIMIT $n",
]


@pytest.mark.parametrize("query", MALICIOUS)
def test_rejects_unsafe_or_invalid(query: str) -> None:
    with pytest.raises(UnsafeCypher):
        ok(query, {"n": "many"} if "$n" in query else None)


def test_rejection_reasons_are_plain_english() -> None:
    with pytest.raises(UnsafeCypher, match="DELETE"):
        ok("MATCH (p:Program) DELETE p RETURN 1")
    with pytest.raises(UnsafeCypher, match="Did you mean `Program`"):
        ok("MATCH (p:Progam) RETURN p")
    with pytest.raises(UnsafeCypher, match="procedure"):
        ok("CALL db.labels() YIELD label RETURN label")


def test_keywords_inside_strings_and_comments_dont_count() -> None:
    c = ok("MATCH (r:BusinessRule) WHERE r.text CONTAINS 'DELETE' // SET nothing\n"
           "RETURN r.name AS name LIMIT 5")
    assert "DELETE" in c.cypher and c.cypher.endswith("LIMIT 5")


def test_an_escaped_quote_keeps_the_string_open(client: TestClient) -> None:
    # In Cypher \' is an escaped quote, so 'x\' DELETE p //' is ONE string: this query only
    # reads. Neo4j's own plan agrees with the masker (no write operator).
    c = ok(r"MATCH (p:Program) WHERE p.name = 'x\' DELETE p //' RETURN p.name AS n")
    assert client.portal.call(check_plan, c).checks[-1] == "Neo4j EXPLAIN passed"


def test_words_that_contain_keywords_are_fine() -> None:
    c = ok("MATCH (p:Program)-[u:USES_FIELD|CALLS]->(x) WITH p, count(x) AS created, "
           "p.startLine AS start RETURN p.name AS reset, created, start, p.offset AS settings")
    assert c.cypher.endswith("LIMIT 300")


def test_unbounded_paths_are_capped() -> None:
    assert "*1..5]" in ok("MATCH (a:Program)-[:CALLS*]->(b:Program) RETURN b").cypher
    assert "*2..5]" in ok("MATCH (a:Program)-[:CALLS*2..]->(b:Program) RETURN b").cypher
    assert "*1..5]" in ok("MATCH (a:Program)-[r:CALLS*..9]->(b:Program) RETURN b").cypher
    kept = ok("MATCH (a:Program)-[:CALLS*1..3]->(b:Program) RETURN b")
    assert "*1..3]" in kept.cypher and not any("capped" in x for x in kept.checks)
    capped = ok("MATCH p = shortestPath((a:Program)-[:CALLS*]-(b:Table)) RETURN p")
    assert "*1..5]" in capped.cypher and any("capped" in x for x in capped.checks)


def test_quantified_path_patterns_are_capped() -> None:
    assert "{1,5}" in ok("MATCH ((a:Program)-[:CALLS]->(b:Program))+ RETURN b").cypher
    assert "{2,5}" in ok("MATCH ((a:Program)-[:CALLS]->(b:Program)){2,} RETURN b").cypher
    assert "{1,3}" in ok("MATCH ((a:Program)-[:CALLS]->(b:Program)){1,3} RETURN b").cypher


def test_arithmetic_after_brackets_is_not_a_quantifier() -> None:
    c = ok("MATCH (p:Program) RETURN size([(p)-[:CALLS]->(q) | q]) * 2 AS twice")
    assert "* 2" in c.cypher


def test_limit_is_added_or_clamped() -> None:
    assert ok("MATCH (p:Program) RETURN p").cypher.endswith("\nLIMIT 300")
    low = ok("MATCH (p:Program) RETURN p ORDER BY p.riskScore DESC LIMIT 20")
    assert low.cypher.endswith("LIMIT 20") and not any("LIMIT" in x for x in low.checks)
    assert ok("MATCH (p:Program) RETURN p LIMIT 5000").cypher.endswith("LIMIT 300")
    param = ok("MATCH (p:Program) RETURN p LIMIT $n", {"n": 9999})
    assert param.params["n"] == 300


def test_limit_inside_a_subquery_isnt_the_final_limit() -> None:
    c = ok("MATCH (t:Table) CALL (t) { MATCH (p:Program)-[:READS]->(t) RETURN p LIMIT 3 } "
           "RETURN t.name AS t, collect(p.name) AS readers")
    assert c.cypher.endswith("\nLIMIT 300")


def test_top_level_union_is_wrapped() -> None:
    c = ok("MATCH (p:Program) RETURN p.name AS name UNION MATCH (t:Table) RETURN t.name AS name")
    assert c.cypher.startswith("CALL () {") and c.cypher.endswith("RETURN *\nLIMIT 300")


def test_trailing_semicolon_is_dropped() -> None:
    assert ";" not in ok("MATCH (p:Program) RETURN p LIMIT 3;").cypher


def test_parameters() -> None:
    c = ok("MATCH (p:Program {name: $name}) RETURN p", {"name": "ACCTUPD", "unused": 1})
    assert c.params == {"name": "ACCTUPD"}
    with pytest.raises(UnsafeCypher):
        ok("MATCH (p:Program {name: $name}) RETURN p", {"name": {"nested": "map"}})
    with pytest.raises(UnsafeCypher):
        ok("MATCH (p:Program {name: $name}) RETURN p", {"bad name": "x", "name": "x"})
    with pytest.raises(UnsafeCypher):
        ok("MATCH (p:Program {name: $name}) RETURN p", {"name": "x" * 500})


def test_mask_keeps_length_and_blanks_literals() -> None:
    q = "MATCH (p) WHERE p.name = 'DELETE' /* SET */ RETURN p // x"
    m = mask(q)
    assert len(m) == len(q) and "DELETE" not in m and "SET" not in m and "RETURN" in m


def test_plan_write_operators_are_rejected() -> None:
    check_operators(["ProduceResults", "Filter", "NodeByLabelScan"])
    for op in ("Create", "MergeCreateNode", "DetachDelete", "SetProperty", "RemoveLabels",
               "Foreach", "LoadCSV", "ProcedureCall", "EmptyResult"):
        with pytest.raises(UnsafeCypher):
            check_operators(["ProduceResults", op])


# ------------------------------------------------------------------- against the live database
# (`client.portal` runs a coroutine on the app's event loop, where the Neo4j driver lives.)
def test_explain_accepts_a_good_query(client: TestClient) -> None:
    checked = ok("MATCH (p:Program {type: 'online'})-[:READS]->(t:Table) "
                 "WITH p, count(DISTINCT t) AS tables WHERE tables > 3 RETURN p, tables")
    out = client.portal.call(check_plan, checked)
    assert out.checks[-1] == "Neo4j EXPLAIN passed"


def test_explain_rejects_what_neo4j_cannot_plan(client: TestClient) -> None:
    for q in ("MATCH (p:Program) RETURN q",  # unknown variable
              "MATCH (p:Program) WITH p RETURN p.name AS n ORDER BY x"):
        with pytest.raises(UnsafeCypher, match="Neo4j couldn't plan"):
            client.portal.call(check_plan, ok(q))
