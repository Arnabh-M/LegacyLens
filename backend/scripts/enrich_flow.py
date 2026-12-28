"""Controlled local CardDemo enrichment. Dry-run unless --apply is supplied."""

import argparse
import json
import os
import tempfile
from collections import Counter
from pathlib import Path
from urllib.parse import urlparse

from neo4j import GraphDatabase

from app import flow
from app.config import get_settings

SYSTEM = "MATCH (s:System) RETURN s.uid AS uid,s.source AS source,elementId(s) AS anchor"
FIELDS = """MATCH (f:Field)
RETURN f.uid AS uid, f.source_file AS file, f.startLine AS line,
coalesce(f.shadowOf,f.name) AS raw, f.copybook AS scope"""
PROGRAMS = """MATCH (p:Program) WHERE p.source_file IS NOT NULL
RETURN p.uid AS uid,p.name AS program,p.source_file AS file,p.loc AS loc"""


def identity(tx):
    rows = tx.run(SYSTEM).data()
    if len(rows) != 1 or rows[0]["uid"] != flow.SYSTEM or rows[0]["source"] != "carddemo":
        raise ValueError("Expected a single CardDemo System")
    return rows[0]["anchor"]


def validate(tx, programs, fields):
    anchor = identity(tx)
    actual = {x["uid"]: (x["program"], x["file"], x["loc"]) for x in tx.run(PROGRAMS)}
    if not programs or programs != actual:
        raise ValueError("Program inventory differs from local source")
    live = tx.run(FIELDS).data()
    if not fields or {x["uid"]: x for x in live} != fields:
        raise ValueError("Field declarations differ from local source")
    return anchor


def prepare():
    from parser.analysis import analyze
    from parser.analysis.engine import evaluate
    from parser.cobol_parser import parse_directory

    rev = flow.revision()
    ir = analyze(flow.SOURCE, revision=rev)
    report = evaluate(ir)
    # Verify the existing parser's identity contract without touching the seed directories.
    with tempfile.TemporaryDirectory() as directory:
        legacy = parse_directory(flow.SOURCE, Path(directory))
    programs = {
        uid: (n["name"], n["source_file"], n["loc"])
        for uid, n in legacy.nodes["Program"].items()
        if n.get("source_file")
    }
    if Counter(p.name for p in ir.programs) != Counter([v[0] for v in programs.values()]):
        raise ValueError("Ambiguous program identity")
    fields = {
        uid: dict(
            uid=uid,
            file=n["source_file"],
            line=n["startLine"],
            raw=n.get("shadowOf", n["name"]),
            scope=n["copybook"],
        )
        for uid, n in legacy.nodes["Field"].items()
    }
    mapped = flow.mapping(report, fields.values())
    if not mapped or not report.flows or not any(m["fieldUid"] for m in mapped.values()):
        raise ValueError("No reliable field mappings")
    if flow.revision() != rev:
        raise ValueError("Source changed during analysis")
    return flow.Snapshot(report, mapped, [p.name for p in ir.programs]), programs, fields


def rows(snapshot, existing):
    r = snapshot.report
    variables = []
    for key, m in snapshot.mapped.items():
        x = r.symbols[key]
        variables.append(
            dict(
                owner=flow.OWNER,
                symbolId=key,
                variable=x.name,
                programUid="Program:" + x.program,
                qualified=list(x.qualified),
                storage=x.storage,
                **vars(x.evidence),
                **m,
            )
        )
    edges = [
        dict(
            owner=flow.OWNER,
            edgeId=flow.edge_id(f),
            source=f.source,
            target=f.target,
            operation=f.site.operation,
            paragraph=f.site.paragraph,
            program=f.site.program,
            statementId=f.site.id,
            evidence=f.site.text,
            confidence=f.confidence,
            status=f.status,
            sourceDefinitions=list(f.source_definitions),
            targetDefinition=f.target_definition,
            reasons=list(f.reasons),
            **vars(f.site.evidence),
        )
        for f in r.flows
    ]
    calls = []
    for c in r.calls:
        link = flow.call_link(c, existing, snapshot.locations)
        origins = {o: vars(r.definitions[o].site) for v in c.reaching.candidates for o in v.origins}
        calls.append(
            dict(
                owner=flow.OWNER,
                siteId=c.site.id,
                programUid="Program:" + c.site.program,
                variable=c.variable,
                symbolId=c.symbol,
                targetUid="Program:" + c.target if c.target else None,
                mechanism=c.site.operation,
                method=c.method,
                confidence=c.confidence,
                status=c.status,
                evidence=c.site.text,
                **vars(c.site.evidence),
                unknownId=link.get("unknownId"),
                candidates=[x.value for x in c.reaching.candidates],
                reasons=list(c.reasons),
                incomplete=c.incomplete,
                assignments=json.dumps(origins, default=vars, sort_keys=True),
            )
        )
    return variables, edges, calls


def install(tx, snapshot, programs, fields, checksum, apply):
    anchor = validate(tx, programs, fields)
    variables, edges, calls = rows(snapshot, tx.run(flow.CALLS).data())
    stats = dict(
        symbols=len(variables),
        edges=len(edges),
        calls=len(calls),
        mapping=dict(Counter(v["mapping"] for v in variables)),
        linkedCalls=sum(bool(c["unknownId"]) for c in calls),
        resolved=sum(c["status"] == "resolved" for c in calls),
        findings=len(snapshot.report.findings),
    )
    if not apply:
        return stats
    # Serialize refreshes. Only private labels and owner-marked records are touched.
    marker = tx.run(
        """MERGE (m:LLFlow:FlowSnapshot {owner:$owner})
        SET m.anchor=$anchor RETURN m.checksum AS old""",
        owner=flow.OWNER,
        anchor=anchor,
    ).single(strict=True)

    def counts():
        return (
            tx.run(
                """CALL () { MATCH (v:LLFlow:FlowVariable {owner:$owner}) RETURN count(v) AS v }
            CALL () { MATCH (:LLFlow)-[f:FLOWS_TO {owner:$owner}]->(:LLFlow) RETURN count(f) AS f }
            CALL () { MATCH (c:LLFlow:FlowCall {owner:$owner}) RETURN count(c) AS c }
            RETURN v,f,c""",
                owner=flow.OWNER,
            )
            .single(strict=True)
            .values()
        )

    expected = [len(variables), len(edges), len(calls)]
    if marker["old"] == checksum and counts() == expected:
        return {**stats, "unchanged": True}
    tx.run(
        """MATCH (:LLFlow:FlowVariable {owner:$owner})-[r:FLOWS_TO {owner:$owner}]->
               (:LLFlow:FlowVariable {owner:$owner}) DELETE r""",
        owner=flow.OWNER,
    ).consume()
    # No DETACH: unexpected third-party links abort the entire transaction.
    tx.run(
        """MATCH (x:LLFlow {owner:$owner}) WHERE x:FlowVariable OR x:FlowCall
         DELETE x""",
        owner=flow.OWNER,
    ).consume()
    ids = {
        row["key"]: row["id"]
        for row in tx.run(
            """UNWIND $items AS row CREATE (v:LLFlow:FlowVariable) SET v=row
        RETURN v.symbolId AS key,elementId(v) AS id""",
            items=variables,
        )
    }
    params = [dict(a=ids[e["source"]], b=ids[e["target"]], props=e) for e in edges]
    tx.run(
        """UNWIND $items AS row MATCH (a:FlowVariable),(b:FlowVariable)
        WHERE elementId(a)=row.a AND elementId(b)=row.b
        CREATE (a)-[r:FLOWS_TO]->(b) SET r=row.props""",
        items=params,
    ).consume()
    tx.run("UNWIND $items AS row CREATE (c:LLFlow:FlowCall) SET c=row", items=calls).consume()
    if counts() != expected:
        raise ValueError("Enrichment count mismatch")
    tx.run(
        """MATCH (m:LLFlow:FlowSnapshot {owner:$owner})
        SET m.checksum=$checksum,m.revision=$revision,m.dataset='carddemo'""",
        owner=flow.OWNER,
        checksum=checksum,
        revision=snapshot.report.revision,
    ).consume()
    return {**stats, "unchanged": False}


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--apply", action="store_true")
    args = cli.parse_args()
    s = get_settings()
    if s.hosted or urlparse(s.neo4j_uri).hostname not in {"localhost", "127.0.0.1", "neo4j"}:
        raise SystemExit("Only the configured local development database is supported")
    with (
        GraphDatabase.driver(s.neo4j_uri, auth=(s.neo4j_user, s.neo4j_password)) as db,
        db.session(database=s.neo4j_database) as session,
    ):
        session.execute_read(identity)
        snapshot, programs, fields = prepare()
        raw = flow.pack(snapshot)
        params = (snapshot, programs, fields, flow.digest(raw), args.apply)
        if args.apply:
            flow.ARTIFACT.parent.mkdir(parents=True, exist_ok=True)
            with tempfile.TemporaryDirectory(dir=flow.ARTIFACT.parent) as tmp:
                staging = Path(tmp) / "snapshot.gz"
                staging.write_bytes(raw)
                if flow.revision() != snapshot.report.revision:
                    raise ValueError("Sources changed")
                stats = session.execute_write(install, *params)
                os.replace(staging, flow.ARTIFACT)
        else:
            stats = session.execute_read(install, *params)
        print(json.dumps(dict(applied=args.apply, **stats), sort_keys=True))


if __name__ == "__main__":
    main()
