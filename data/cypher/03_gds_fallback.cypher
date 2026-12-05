// No GDS (e.g. some Aura tiers): use the owning Module as the community.
MATCH (m:Module)
WITH m ORDER BY m.name
WITH collect(m) AS modules
UNWIND range(0, size(modules) - 1) AS i
WITH modules[i] AS m, i
MATCH (m)-[:CONTAINS]->(p:Program)
SET p.communityId = i;

MATCH (s:System) SET s.communityMethod = 'module';
