// Loading is done by data/loader/load.py with batched, parameterised UNWIND statements
// (works on local Docker and on Aura, where LOAD CSV cannot read local files).
// The two statement shapes it uses are:
//
//   UNWIND $rows AS row
//   CREATE (n:<Label>) SET n = row
//
//   UNWIND $rows AS row
//   MATCH (a:<FromLabel> {uid: row.from_uid})
//   MATCH (b:<ToLabel>   {uid: row.to_uid})
//   CREATE (a)-[r:<TYPE>]->(b) SET r = row.props
//
// Labels and types come from a fixed allow-list in load.py, never from data.
