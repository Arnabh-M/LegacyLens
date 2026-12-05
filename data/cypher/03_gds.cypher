// Community detection with GDS Louvain over the program call graph.
// Run only when GDS is installed (seed.py checks); otherwise 03_gds_fallback.cypher runs.
CALL gds.graph.drop('programCalls', false) YIELD graphName RETURN graphName;

CALL gds.graph.project('programCalls', 'Program', {CALLS: {orientation: 'UNDIRECTED'}})
YIELD nodeCount, relationshipCount
RETURN nodeCount, relationshipCount;

CALL gds.louvain.write('programCalls', {writeProperty: 'communityId', concurrency: 1})
YIELD communityCount, modularity
RETURN communityCount, modularity;

CALL gds.graph.drop('programCalls') YIELD graphName RETURN graphName;

MATCH (s:System) SET s.communityMethod = 'louvain';
