// ---------------------------------------------------------------------------
// 1. Tidy communities: renumber to 0..k-1 and give each Module its majority community.
// ---------------------------------------------------------------------------
MATCH (p:Program)
WITH DISTINCT p.communityId AS c ORDER BY c
WITH collect(c) AS cs
MATCH (p:Program)
SET p.communityId = [i IN range(0, size(cs) - 1) WHERE cs[i] = p.communityId][0];

MATCH (m:Module)-[:CONTAINS]->(p:Program)
WITH m, p.communityId AS c, count(*) AS n
ORDER BY n DESC, c
WITH m, collect(c)[0] AS c
SET m.communityId = c;

// Sizes for overview bubbles.
MATCH (m:Module)
SET m.programCount = COUNT { (m)-[:CONTAINS]->(:Program) };
MATCH (d:Domain)
SET d.programCount = COUNT { (d)-[:HAS_MODULE]->(:Module)-[:CONTAINS]->(:Program) },
    d.moduleCount = COUNT { (d)-[:HAS_MODULE]->(:Module) };

// ---------------------------------------------------------------------------
// 2. Module-level DEPENDS_ON, aggregated from program-level edges:
//    calls between modules, data dependencies (A reads a table B writes), and
//    unresolved calls whose candidate targets live in another module.
// ---------------------------------------------------------------------------
MATCH ()-[d:DEPENDS_ON]->() DELETE d;

CALL () {
  MATCH (ma:Module)-[:CONTAINS]->(:Program)-[c:CALLS]->(:Program)<-[:CONTAINS]-(mb:Module)
  WHERE ma <> mb
  RETURN ma, mb, c.confidence AS conf
  UNION ALL
  MATCH (ma:Module)-[:CONTAINS]->(:Program)-[r:READS]->(:Table)<-[:WRITES]-(:Program)
        <-[:CONTAINS]-(mb:Module)
  WHERE ma <> mb
  RETURN ma, mb, r.confidence AS conf
  UNION ALL
  MATCH (ma:Module)-[:CONTAINS]->(:Program)-[:CALLS]->(u:Unknown)
  UNWIND u.candidates AS cand
  MATCH (mb:Module)-[:CONTAINS]->(:Program {name: cand})
  WHERE ma <> mb
  RETURN ma, mb, 'unresolved' AS conf
}
WITH ma, mb, count(*) AS weight,
     sum(CASE conf WHEN 'certain' THEN 1 ELSE 0 END) AS certainCount,
     sum(CASE conf WHEN 'inferred' THEN 1 ELSE 0 END) AS inferredCount,
     sum(CASE conf WHEN 'unresolved' THEN 1 ELSE 0 END) AS unresolvedCount
CREATE (ma)-[:DEPENDS_ON {
  weight: weight, certainCount: certainCount, inferredCount: inferredCount,
  unresolvedCount: unresolvedCount,
  confidence: CASE WHEN certainCount = weight THEN 'certain' ELSE 'inferred' END,
  evidence: 'derived from ' + toString(weight) + ' program-level edges'
}]->(mb);

// ---------------------------------------------------------------------------
// 3. Risk factors per Program (BUILD_PLAN 11.3).
// ---------------------------------------------------------------------------
MATCH (p:Program)
SET p.fanIn = COUNT { (:Program)-[:CALLS]->(p) },
    p.fanOut = COUNT { (p)-[:CALLS]->() },
    p.unresolvedOut = COUNT { (p)-[c:CALLS]->() WHERE c.confidence = 'unresolved' };

MATCH (p:Program)
OPTIONAL MATCH path = (p)-[:CALLS*1..5]->(:Program)
WITH p, coalesce(max(length(path)), 0) AS depth
SET p.maxDepth = depth;

MATCH (p:Program)
OPTIONAL MATCH (p)-[:CONTAINS]->(:Paragraph)<-[:IMPLEMENTED_IN]-(r1:BusinessRule)
WITH p, collect(DISTINCT r1) AS implemented
OPTIONAL MATCH (p)-[:READS|WRITES]->(:Table)<-[:GOVERNS]-(r2:BusinessRule)
WITH p, implemented, collect(DISTINCT r2) AS governing
SET p.rulesTouched = size(implemented + [r IN governing WHERE NOT r IN implemented]);

// Tables written by more than one program are "shared".
MATCH (p:Program)
SET p.sharedTableWrites = COUNT {
  (p)-[:WRITES]->(t:Table) WHERE COUNT { (t)<-[:WRITES]-(:Program) } > 1
};

// ---------------------------------------------------------------------------
// 4. Risk score 0-100: min-max normalise each factor across all programs, weight, sum.
//    Contributions are stored so the API can explain "Why 78?" factor by factor.
// ---------------------------------------------------------------------------
MATCH (p:Program)
WITH collect(p) AS ps,
     min(p.fanIn) AS a1, max(p.fanIn) AS b1, min(p.fanOut) AS a2, max(p.fanOut) AS b2,
     min(p.maxDepth) AS a3, max(p.maxDepth) AS b3, min(p.rulesTouched) AS a4,
     max(p.rulesTouched) AS b4, min(p.sharedTableWrites) AS a5, max(p.sharedTableWrites) AS b5,
     min(p.unresolvedOut) AS a6, max(p.unresolvedOut) AS b6
UNWIND ps AS p
WITH p,
     25.0 * CASE WHEN b1 = a1 THEN 0.0 ELSE toFloat(p.fanIn - a1) / (b1 - a1) END AS c1,
     15.0 * CASE WHEN b2 = a2 THEN 0.0 ELSE toFloat(p.fanOut - a2) / (b2 - a2) END AS c2,
     15.0 * CASE WHEN b3 = a3 THEN 0.0 ELSE toFloat(p.maxDepth - a3) / (b3 - a3) END AS c3,
     15.0 * CASE WHEN b4 = a4 THEN 0.0 ELSE toFloat(p.rulesTouched - a4) / (b4 - a4) END AS c4,
     15.0 * CASE WHEN b5 = a5 THEN 0.0 ELSE toFloat(p.sharedTableWrites - a5) / (b5 - a5) END
       AS c5,
     15.0 * CASE WHEN b6 = a6 THEN 0.0 ELSE toFloat(p.unresolvedOut - a6) / (b6 - a6) END AS c6
SET p.riskFanIn = c1, p.riskFanOut = c2, p.riskDepth = c3, p.riskRules = c4,
    p.riskSharedWrites = c5, p.riskUnresolved = c6,
    p.riskScore = toInteger(round(c1 + c2 + c3 + c4 + c5 + c6)),
    p.riskBand = CASE WHEN round(c1 + c2 + c3 + c4 + c5 + c6) >= 70 THEN 'high'
                      WHEN round(c1 + c2 + c3 + c4 + c5 + c6) >= 40 THEN 'medium'
                      ELSE 'low' END;
