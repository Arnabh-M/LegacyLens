"""Few-shot examples for Text2Cypher (BUILD_PLAN 10.3 step 4): question -> the JSON we want back.

Written against this graph's schema, in the style the validator accepts (parameters, bounded
paths, LIMIT, nodes returned so they can be drawn). `tests/test_text2cypher.py` checks that every
one passes the validator and Neo4j's EXPLAIN, so the examples can never teach a bad habit.
None of them is a BUILD_PLAN acceptance question.
"""

from __future__ import annotations

from typing import Any

FEWSHOTS: tuple[tuple[str, dict[str, Any]], ...] = (
    ("Which programs call ACCTVAL?", {
        "kind": "cypher",
        "cypher": "MATCH (c:Program)-[r:CALLS]->(t:Program {name: $name})\n"
                  "RETURN c, r.confidence AS confidence\nORDER BY c.riskScore DESC\nLIMIT 100",
        "params": {"name": "ACCTVAL"},
        "interpretation": "Find the programs that call ACCTVAL directly, riskiest first."}),
    ("Which tables are read by more than 10 programs?", {
        "kind": "cypher",
        "cypher": "MATCH (p:Program)-[:READS]->(t:Table)\nWITH t, count(DISTINCT p) AS readers\n"
                  "WHERE readers > $n\nRETURN t, readers\nORDER BY readers DESC\nLIMIT 100",
        "params": {"n": 10},
        "interpretation": "Find tables that more than 10 different programs read, most-read "
                          "first."}),
    ("Which copybooks define a field with PIC X(30)?", {
        "kind": "cypher",
        "cypher": "MATCH (c:Copybook)-[:DEFINES]->(f:Field)\nWHERE f.pic = $pic\n"
                  "RETURN c, collect(f.name) AS fields\nLIMIT 100",
        "params": {"pic": "PIC X(30)"},
        "interpretation": "Find copybooks that define at least one PIC X(30) data item, with "
                          "those items."}),
    ("Which business rules are implemented in LNCALC01?", {
        "kind": "cypher",
        "cypher": "MATCH (r:BusinessRule)-[:IMPLEMENTED_IN]->(:Paragraph)<-[:CONTAINS]-"
                  "(p:Program {name: $name})\nRETURN DISTINCT r, r.text AS rule\nLIMIT 100",
        "params": {"name": "LNCALC01"},
        "interpretation": "Find the business rules implemented in a paragraph of LNCALC01."}),
    ("Which batch jobs run programs in the PAYMENTS domain?", {
        "kind": "cypher",
        "cypher": "MATCH (j:Job)-[:RUNS]->(p:Program {domain: $domain})\n"
                  "RETURN j, j.schedule AS schedule, collect(DISTINCT p.name) AS programs\n"
                  "LIMIT 100",
        "params": {"domain": "PAYMENTS"},
        "interpretation": "Find batch jobs that run at least one PAYMENTS program, and which "
                          "programs they run."}),
    ("Which programs have calls we couldn't resolve?", {
        "kind": "cypher",
        "cypher": "MATCH (p:Program)-[r:CALLS]->(u:Unknown)\n"
                  "RETURN p, u.hint AS hint, r.evidence AS evidence\n"
                  "ORDER BY p.riskScore DESC\nLIMIT 100",
        "params": {},
        "interpretation": "Find programs with a dynamic call whose target is only known at run "
                          "time, with where it happens."}),
    ("Which program groups does ACCOUNTS-CORE depend on most?", {
        "kind": "cypher",
        "cypher": "MATCH (m:Module {name: $name})-[d:DEPENDS_ON]->(o:Module)\n"
                  "RETURN o, d.weight AS calls\nORDER BY calls DESC\nLIMIT 20",
        "params": {"name": "ACCOUNTS-CORE"},
        "interpretation": "Find the modules ACCOUNTS-CORE depends on, by number of calls."}),
    ("Show call chains from ACCTUPD that include an inferred call, up to 2 steps", {
        "kind": "cypher",
        "cypher": "MATCH path = (a:Program {name: $name})-[:CALLS*1..2]->(b:Program)\n"
                  "WHERE any(r IN relationships(path) WHERE r.confidence = 'inferred')\n"
                  "RETURN path\nLIMIT 50",
        "params": {"name": "ACCTUPD"},
        "interpretation": "Find call chains of up to 2 steps from ACCTUPD in which at least one "
                          "call is inferred, not certain."}),
    ("How many programs does each domain have, and how many are high risk?", {
        "kind": "cypher",
        "cypher": "MATCH (p:Program)\nRETURN p.domain AS domain, count(*) AS programs,\n"
                  "       sum(CASE WHEN p.riskBand = 'high' THEN 1 ELSE 0 END) AS highRisk\n"
                  "ORDER BY programs DESC\nLIMIT 50",
        "params": {},
        "interpretation": "Count programs per business domain, and how many of them are high "
                          "risk."}),
    ("Which data items of CUSTREC are stored in DB2, and where?", {
        "kind": "cypher",
        "cypher": "MATCH (c:Copybook {name: $name})-[:DEFINES]->(f:Field)-[m:MAPS_TO]->"
                  "(col:Column)<-[:HAS_COLUMN]-(t:Table)\n"
                  "RETURN f, t.name AS table, col.name AS column, m.confidence AS confidence\n"
                  "LIMIT 100",
        "params": {"name": "CUSTREC"},
        "interpretation": "Find the data items of copybook CUSTREC that map to a DB2 column, "
                          "with the table and column."}),
    ("Which programs nobody calls?", {
        "kind": "template", "intent": "orphans", "params": {"kind": "programs"},
        "interpretation": "Use the vetted question: programs with no caller, job or "
                          "transaction."}),
    ("What's the weather in Paris?", {
        "kind": "none",
        "reason": "The graph describes the COBOL system, not the weather."}),
)
