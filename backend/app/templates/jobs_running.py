"""jobs_running: which batch jobs and online transactions run program P, directly or through a
chain of calls (up to 3 programs in between). The chain is drawn so you can see how."""

from __future__ import annotations

from typing import Any

from app.models.ask import AskAnswer
from app.templates.base import Names, Param, Template, bounded, plural


def cypher(p: dict[str, Any]) -> str:
    return f"""MATCH (t:Program {{uid: $id}})
MATCH path = (s)-[:RUNS|INVOKES]->(:Program)-[:CALLS*0..{bounded(p['depth'], 0, 5)}]->(t)
WHERE s:Job OR s:Transaction
WITH s, path ORDER BY length(path)
WITH s, collect(path)[0] AS path
UNWIND range(0, length(path) - 1) AS i
WITH nodes(path)[i] AS b, length(path) - i AS hop, relationships(path)[i] AS r
RETURN b{{.*, _label: labels(b)[0]}} AS n, hop, 'upstream' AS dir,
  [{{id: elementId(r), type: type(r), source: startNode(r).uid, target: endNode(r).uid,
    props: properties(r)}}] AS edges
ORDER BY CASE WHEN b:Program THEN 1 ELSE 0 END, hop, b.name
LIMIT $limit"""


def note(r: dict[str, Any]) -> str:
    n, hop = r["n"], r["hop"]
    if n["_label"] == "Job":
        how = "directly" if hop == 1 else f"through {hop - 1} program{'s' if hop > 2 else ''}"
        return f"Batch job, {n.get('schedule', 'scheduled')}: runs it {how}"
    if n["_label"] == "Transaction":
        how = "directly" if hop == 1 else f"through {hop - 1} program{'s' if hop > 2 else ''}"
        return f"Screen transaction: starts it {how}"
    return "On the way (calls towards it)"


def summarize(a: AskAnswer, p: dict[str, Any], name: Names) -> str:
    jobs = [r for r in a.rows if r.label == "Job"]
    txns = [r for r in a.rows if r.label == "Transaction"]
    x = name(p["id"])
    if not jobs and not txns:
        return f"No batch job or transaction reaches {x} within {p['depth']} calls."
    direct = sum(1 for r in jobs + txns if r.hop == 1)
    return (f"{x} runs under {plural(len(jobs), 'batch job')} and "
            f"{plural(len(txns), 'screen transaction')}; {direct} start it directly.")


TEMPLATE = Template(
    intent="jobs_running", title="What runs a program",
    params=(Param("id", "entity", "Program", labels=("Program",)),
            Param("depth", "int", "Programs in between, at most", default=3, lo=0, hi=5),
            Param("limit", "int", "At most", default=140, lo=10, hi=140)),
    examples=("Which jobs run ACCTUPD?", "When does PAYPOST run?"),
    describe=lambda p, name: (f"Find the batch jobs and screen transactions that run "
                              f"{name(p['id'])}, directly or through up to {p['depth']} programs "
                              f"that call it, with the chain of calls."),
    cypher=cypher, summarize=summarize, anchor="id", note=note)
