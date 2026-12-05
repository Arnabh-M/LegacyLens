"""The dependency matrix (BUILD_PLAN 13.2, D-060).

Module level reads the precomputed `DEPENDS_ON` (data/cypher/04_precompute.cypher). Program level
(inside one module) computes the same three kinds of dependency live:
  * calls: A CALLs B;
  * data: A READS a table that B WRITES (A depends on B's data);
  * unresolved: A has a dynamic CALL whose possible targets include B.
`links()` lists the program-level links behind one cell, so a cell's links add up to its weight.
"""

from __future__ import annotations

from app.db.cache import cached
from app.db.driver import run_read
from app.db.graphio import BadId, NotFound, parse_id
from app.models.lenses import MatrixCell, MatrixLink, MatrixPayload, MatrixRow

COUNTS = """count(*) AS weight,
  sum(CASE conf WHEN 'certain' THEN 1 ELSE 0 END) AS certain,
  sum(CASE conf WHEN 'inferred' THEN 1 ELSE 0 END) AS inferred,
  sum(CASE conf WHEN 'unresolved' THEN 1 ELSE 0 END) AS unresolved"""

PROGRAM_CELLS = f"""
MATCH (m:Module {{uid: $module}})-[:CONTAINS]->(pa:Program)
CALL (pa, m) {{
  MATCH (pa)-[c:CALLS]->(pb:Program)<-[:CONTAINS]-(m) WHERE pa <> pb
  RETURN pb, c.confidence AS conf
  UNION ALL
  MATCH (pa)-[r:READS]->(:Table)<-[:WRITES]-(pb:Program)<-[:CONTAINS]-(m) WHERE pa <> pb
  RETURN pb, r.confidence AS conf
  UNION ALL
  MATCH (pa)-[:CALLS]->(u:Unknown) UNWIND u.candidates AS cand
  MATCH (pb:Program {{name: cand}})<-[:CONTAINS]-(m) WHERE pa <> pb
  RETURN pb, 'unresolved' AS conf
}}
RETURN pa.uid AS source, pb.uid AS target, {COUNTS}"""

# The two ends of a cell, at each level. Fixed text, chosen by the label of a parsed id.
ENDS = {
    "Module": ("MATCH (:Module {uid: $source})-[:CONTAINS]->(pa:Program)",
               "EXISTS { (pb)<-[:CONTAINS]-(:Module {uid: $target}) }"),
    "Program": ("MATCH (pa:Program {uid: $source})", "pb.uid = $target"),
}

LINKS = """{start}
CALL (pa) {{
  MATCH (pa)-[c:CALLS]->(pb:Program) WHERE pa <> pb AND {end}
  RETURN 'calls' AS kind, pb, null AS via, c.evidence AS evidence, c.confidence AS confidence
  UNION ALL
  MATCH (pa)-[r:READS]->(t:Table)<-[:WRITES]-(pb:Program) WHERE pa <> pb AND {end}
  RETURN 'data' AS kind, pb, t.name AS via, r.evidence AS evidence, r.confidence AS confidence
  UNION ALL
  MATCH (pa)-[c:CALLS]->(u:Unknown) UNWIND u.candidates AS cand
  MATCH (pb:Program {{name: cand}}) WHERE pa <> pb AND {end}
  RETURN 'unresolved' AS kind, pb, u.name AS via, c.evidence AS evidence,
         'unresolved' AS confidence
}}
RETURN kind, pa.uid AS fromId, pa.name AS fromName, pb.uid AS toId, pb.name AS toName, via,
       coalesce(evidence, '') AS evidence, confidence
ORDER BY kind, fromName, toName LIMIT 200"""


def _cells(rows: list[dict]) -> list[MatrixCell]:
    return [MatrixCell(source=r["source"], target=r["target"], weight=r["weight"],
                       certain=r["certain"], inferred=r["inferred"], unresolved=r["unresolved"])
            for r in rows]


@cached(ttl=300)
async def module_matrix() -> MatrixPayload:
    rows = await run_read(
        "MATCH (m:Module) RETURN m.uid AS id, m.name AS name, m.domain AS grp, "
        "m.communityId AS cluster, coalesce(m.programCount, 0) AS size ORDER BY grp, name", {})
    cells = await run_read(
        "MATCH (a:Module)-[d:DEPENDS_ON]->(b:Module) RETURN a.uid AS source, b.uid AS target, "
        "d.weight AS weight, d.certainCount AS certain, d.inferredCount AS inferred, "
        "d.unresolvedCount AS unresolved", {})
    return MatrixPayload(
        level="module",
        rows=[MatrixRow(id=r["id"], name=r["name"], group=r["grp"] or "?", cluster=r["cluster"],
                        size=r["size"]) for r in rows],
        cells=_cells(cells))


@cached(ttl=300)
async def program_matrix(module_id: str) -> MatrixPayload:
    label, uid = parse_id(module_id)
    if label != "Module":
        raise BadId("module must be a Module id, e.g. Module:ACCOUNTS-CORE")
    rows = await run_read(
        "MATCH (:Module {uid: $module})-[:CONTAINS]->(p:Program) RETURN p.uid AS id, "
        "p.name AS name, p.domain AS grp, p.communityId AS cluster, coalesce(p.loc, 0) AS size, "
        "p.riskBand AS band ORDER BY name", {"module": uid})
    if not rows:
        raise NotFound(f"No such module (or it has no programs): {uid}")
    cells = await run_read(PROGRAM_CELLS, {"module": uid})
    return MatrixPayload(
        level="program", scope=uid,
        rows=[MatrixRow(id=r["id"], name=r["name"], group=r["grp"] or "?", cluster=r["cluster"],
                        size=r["size"], riskBand=r["band"]) for r in rows],
        cells=_cells(cells))


@cached(ttl=300)
async def links(source: str, target: str) -> list[MatrixLink]:
    """The program-level links that make up the cell `source` row × `target` column."""
    (la, a), (lb, b) = parse_id(source), parse_id(target)
    if la != lb or la not in ENDS:
        raise BadId("source and target must both be modules or both be programs")
    start, end = ENDS[la]
    rows = await run_read(LINKS.format(start=start, end=end), {"source": a, "target": b})
    return [MatrixLink(**r) for r in rows]
