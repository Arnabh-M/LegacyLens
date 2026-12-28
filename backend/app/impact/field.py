"""Field mode (BUILD_PLAN 11.2): "what is affected if field F changes", as three hops.

  hop 1  the copybook that defines F, the DB2 columns F maps to, rules that govern F
  hop 2  every program that includes the copybook (split: uses F / only includes it),
         and the tables of those columns
  hop 3  other programs that read or write those tables, rules that govern the tables or are
         implemented where F is used, the jobs and transactions that run any affected program,
         and the calls from affected programs that couldn't be resolved

Each affected program gets a checklist tag (must_change / must_test / safe) with a reason.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from typing import Any

from app.db.driver import run_read
from app.db.graphio import BadId, NotFound, parse_id, to_edge, to_node
from app.impact import actions, tier
from app.impact.collect import EDGE_R, NODE_B, Collector, plural
from app.impact.traversal import collect_unresolved
from app.models.graph import GraphEdge, GraphNode
from app.models.impact import (
    ChangeType,
    ChecklistItem,
    FieldCounts,
    FieldImpactResult,
    ImpactHop,
    ScopeItem,
    UnresolvedEvent,
)

CHANGE_TEXT = {"length": "a length change", "type": "a type change", "rename": "a rename",
               "delete": "removing the field"}

# The queries field mode runs, in order (named so the Ask card can show exactly these, D-043).
Q_HOP1 = ("MATCH (a:Field {uid: $uid}) CALL (a) { "
          "MATCH (b:Copybook)-[r:DEFINES]->(a) RETURN r, b UNION ALL "
          "MATCH (a)-[r:MAPS_TO]->(b:Column) RETURN r, b UNION ALL "
          "MATCH (b:BusinessRule)-[r:GOVERNS]->(a) RETURN r, b } "
          f"RETURN {NODE_B} AS n, {EDGE_R} AS e ORDER BY labels(b)[0], b.name")
Q_INCLUDERS = (
    "MATCH (f:Field {uid: $uid})<-[:DEFINES]-(c:Copybook)<-[r:INCLUDES]-(b:Program) "
    "OPTIONAL MATCH (b)-[:CONTAINS]->(para:Paragraph)-[u:USES_FIELD]->(f) "
    "WITH f, b, r, para, u ORDER BY para.name "
    "WITH f, b, r, collect(CASE WHEN u IS NULL THEN NULL ELSE {para: para.name, "
    "mode: u.mode, confidence: u.confidence, evidence: u.evidence} END) AS uses "
    f"RETURN f.uid AS field, {NODE_B} AS n, {EDGE_R} AS e, uses "
    "ORDER BY coalesce(b.riskScore, 0) DESC, b.name")
Q_TABLES = ("MATCH (:Field {uid: $uid})-[:MAPS_TO]->(c:Column)<-[r:HAS_COLUMN]-(b:Table) "
            f"RETURN {NODE_B} AS n, {EDGE_R} AS e ORDER BY b.name")
Q_ACCESS = ("MATCH (b:Program)-[r:READS|WRITES]->(t:Table) WHERE t.uid IN $tables "
            f"RETURN t.name AS table, {NODE_B} AS n, {EDGE_R} AS e ORDER BY b.name")
Q_TABLE_RULES = ("MATCH (b:BusinessRule)-[r:GOVERNS]->(t:Table) WHERE t.uid IN $tables "
                 f"RETURN {NODE_B} AS n, {EDGE_R} AS e ORDER BY b.name")
Q_IMPL_RULES = (  # rules implemented in the paragraphs that use the field
    "MATCH (:Field {uid: $uid})<-[u:USES_FIELD]-(para:Paragraph)<-[i:IMPLEMENTED_IN]-"
    "(b:BusinessRule) MATCH (p:Program)-[:CONTAINS]->(para) "
    f"RETURN {NODE_B} AS n, p.uid AS program, para.name AS para, i.evidence AS evidence, "
    "u.confidence AS conf ORDER BY b.name")
Q_RUNS = ("MATCH (b)-[r:RUNS|INVOKES]->(p:Program) WHERE p.uid IN $programs "
          f"RETURN {NODE_B} AS n, {EDGE_R} AS e, p.name AS program "
          "ORDER BY labels(b)[0], b.name")
QUERIES = (("hop 1: the copybook, the columns and the rules on the field", Q_HOP1),
           ("hop 2: programs that include the copybook, and how they use the field", Q_INCLUDERS),
           ("hop 2: the tables of the mapped columns", Q_TABLES),
           ("hop 3: other programs that read or write those tables ($tables)", Q_ACCESS),
           ("hop 3: rules on those tables", Q_TABLE_RULES),
           ("hop 3: rules implemented where the field is used", Q_IMPL_RULES),
           ("hop 3: jobs and transactions that run an affected program ($programs)", Q_RUNS))


def field_uid(field_name: str | None, node_id: str | None) -> str:
    if node_id:
        label, uid = parse_id(node_id)
        if label != "Field":
            raise BadId("Field mode needs a Field id, e.g. Field:CUST-ACCT-NO")
        return uid
    return parse_id(f"Field:{(field_name or '').strip().upper()}")[1]


def tag_program(uses: bool, mode: str | None, change: ChangeType, pic: str | None,
                new_pic: str | None, paras: list[str], field: str,
                inferred: bool) -> tuple[str, str]:
    """(tag, reason) for a program that includes the field's copybook (D-033)."""
    if not uses:
        return "must_test", (f"Includes the copybook but never uses {field}: recompile and "
                             f"regression-test (the record layout changes under it).")
    where = ", ".join(paras[:3]) + ("…" if len(paras) > 3 else "")
    verb = "Writes" if mode == "write" else "Reads"
    detail = {
        "length": f"{pic} → {new_pic}" if pic and new_pic else "the new length",
        "type": f"the new type{f' ({new_pic})' if new_pic else ''}",
        "rename": "the new name",
        "delete": "the field's removal",
    }[change]
    reason = f"{verb} {field} in {where}: update for {detail}, then test."
    if inferred:
        reason += " (Usage was inferred, e.g. through a REDEFINES: confirm in the source.)"
    return "must_change", reason


def tag_table_user(change: ChangeType, tables: list[str]) -> tuple[str, str]:
    t = ", ".join(tables)
    if change == "rename":
        return "safe", (f"Uses {t} only. Renaming the COBOL field leaves the stored column "
                        f"as it is.")
    return "must_test", f"Reads or writes {t}, whose column changes with the field: test it."


async def stream(field_name: str | None = None, node_id: str | None = None,
                 change: ChangeType = "length", new_pic: str | None = None,
                 include_inferred: bool = True, max_depth: int = 3,
                 ) -> AsyncIterator[ImpactHop | UnresolvedEvent | FieldImpactResult]:
    uid = field_uid(field_name, node_id)
    if new_pic and not new_pic.strip().upper().startswith("PIC"):
        new_pic = f"PIC {new_pic.strip()}"
    rows = await run_read(f"MATCH (b:Field {{uid: $uid}}) RETURN {NODE_B} AS n", {"uid": uid})
    if not rows:
        raise NotFound(f"No such field: {uid}")
    start = to_node(rows[0]["n"], hop=0)
    fname, pic = start.name, start.props.get("pic")
    col = Collector(start)
    depth = min(max_depth, 3)
    hidden = 0

    def take(rs: list[dict[str, Any]], hop: int) -> tuple[list[GraphNode], list[GraphEdge]]:
        nonlocal hidden
        nodes, edges = [], []
        for r in rs:
            if not include_inferred and r["e"]["props"].get("confidence") == "inferred":
                hidden += 1
                continue
            n = to_node(r["n"], hop=hop, direction="downstream")
            if col.add_node(n):
                nodes.append(n)
            e = to_edge(r["e"])
            if col.add_edge(e):
                edges.append(e)
        return nodes, edges

    # ---- hop 1: copybook, columns, rules on the field itself
    rs = await run_read(Q_HOP1, {"uid": uid})
    n1, e1 = take(rs, 1)
    yield ImpactHop(hop=1, of=depth, nodes=n1, edges=e1)
    if depth < 2:
        yield UnresolvedEvent()
        yield _result(col, change, new_pic, [], [], hidden)
        return

    # ---- hop 2: includers (with how they use the field) and the mapped tables
    progs = await run_read(Q_INCLUDERS, {"uid": uid})
    nodes, edges = take(progs, 2)
    checklist: dict[str, ChecklistItem] = {}
    for r in progs:
        pid = r["n"]["uid"]
        if pid not in col.nodes:
            continue
        uses = [u for u in r["uses"]
                if include_inferred or u["confidence"] != "inferred"]
        hidden += len(r["uses"]) - len(uses)
        if uses:  # one line per program: Program -USES_FIELD-> Field, via its paragraphs
            certain = any(u["confidence"] == "certain" for u in uses)
            e = GraphEdge(id=f"uses:{pid}->{uid}", type="USES_FIELD", source=pid, target=uid,
                          confidence="certain" if certain else "inferred",
                          evidence=uses[0]["evidence"],
                          props={"via": [u["para"] for u in uses], "derived": True,
                                 "mode": "write" if any(u["mode"] == "write" for u in uses)
                                 else "read"})
            if col.add_edge(e):
                edges.append(e)
        mode = ("write" if any(u["mode"] == "write" for u in uses) else "read") if uses else None
        paras = [u["para"] for u in uses]
        inferred = bool(uses) and all(u["confidence"] == "inferred" for u in uses)
        t, why = tag_program(bool(uses), mode, change, pic, new_pic, paras, fname, inferred)
        checklist[pid] = ChecklistItem(
            id=pid, name=r["n"]["name"], tag=t, reason=why, usesField=bool(uses), mode=mode,
            paragraphs=paras, evidence=[u["evidence"] for u in uses] or [r["e"]["props"].get(
                "evidence", "")], confidence="inferred" if inferred else "certain",
            riskScore=r["n"].get("riskScore"))
    tables = await run_read(Q_TABLES, {"uid": uid})
    tn, te = take(tables, 2)
    yield ImpactHop(hop=2, of=depth, nodes=nodes + tn, edges=edges + te)
    table_ids = [n.id for n in col.nodes.values() if n.label == "Table"]
    if depth < 3:
        yield UnresolvedEvent()
        yield _result(col, change, new_pic, list(checklist.values()), [], hidden)
        return

    # ---- hop 3: table users, rules, jobs/transactions, unresolved calls
    access = await run_read(Q_ACCESS, {"tables": table_ids})
    nodes, edges = take(access, 3)
    via: dict[str, set[str]] = {}
    for r in access:
        pid = r["n"]["uid"]
        if pid in col.nodes and pid not in checklist:
            via.setdefault(pid, set()).add(r["table"])
    for pid, ts in sorted(via.items()):
        t, why = tag_table_user(change, sorted(ts))
        checklist[pid] = ChecklistItem(id=pid, name=col.nodes[pid].name, tag=t, reason=why,
                                       usesField=False,
                                       riskScore=col.nodes[pid].props.get("riskScore"))
    rules = await run_read(Q_TABLE_RULES, {"tables": table_ids})
    rn, re_ = take(rules, 3)
    nodes, edges = nodes + rn, edges + re_
    impl = await run_read(Q_IMPL_RULES, {"uid": uid})
    for r in impl:
        if not include_inferred and r["conf"] == "inferred":
            continue
        n = to_node(r["n"], hop=3, direction="downstream")
        if col.add_node(n):
            nodes.append(n)
        e = GraphEdge(id=f"impl:{n.id}->{r['program']}", type="IMPLEMENTED_IN", source=n.id,
                      target=r["program"], evidence=r["evidence"] or "",
                      props={"via": [r["para"]], "derived": True})
        if col.add_edge(e):
            edges.append(e)
    programs = sorted(checklist)
    runs = await run_read(Q_RUNS, {"programs": programs})
    jn, je = take(runs, 3)
    yield ImpactHop(hop=3, of=depth, nodes=nodes + jn, edges=edges + je)

    scope: dict[str, ScopeItem] = {}
    for r in runs:
        b = r["n"]
        item = scope.setdefault(b["uid"], ScopeItem(
            id=b["uid"], name=b["name"], label=b["_label"], schedule=b.get("schedule")))
        if r["program"] not in item.programs:
            item.programs.append(r["program"])
    yield await collect_unresolved(col)
    yield _result(col, change, new_pic, list(checklist.values()),
                  sorted(scope.values(), key=lambda s: (s.label, s.name)), hidden)


ORDER = {"must_change": 0, "must_test": 1, "safe": 2}


def _result(col: Collector, change: ChangeType, new_pic: str | None,
            checklist: list[ChecklistItem], scope: list[ScopeItem],
            hidden: int) -> FieldImpactResult:
    by = col.summary().byLabel
    inc = _includers(col)
    counts = FieldCounts(
        programsUsing=sum(1 for c in checklist if c.usesField),
        programsIncludeOnly=sum(1 for c in checklist if not c.usesField and c.id in inc),
        programsViaTables=sum(1 for c in checklist if c.id not in inc),
        tables=by.get("Table", 0), columns=by.get("Column", 0), rules=by.get("BusinessRule", 0),
        jobs=sum(1 for s in scope if s.label == "Job"),
        transactions=sum(1 for s in scope if s.label == "Transaction"),
        unresolved=len(col.unresolved), hiddenInferred=hidden)
    c = counts
    text = (f"{plural(c.programsUsing, 'Program')} use this field"
            f" ({c.programsIncludeOnly} more only include its copybook), "
            f"{plural(c.tables, 'Table')}, {plural(c.rules, 'BusinessRule')}, "
            f"{plural(c.jobs, 'Job')}.")
    if c.programsViaTables:
        text += f" {plural(c.programsViaTables, 'Program')} more use those tables."
    if c.unresolved:
        text += f" {c.unresolved} call{'' if c.unresolved == 1 else 's'} couldn't be resolved."
    checklist.sort(key=lambda i: (ORDER[i.tag], -(i.riskScore or 0), i.name))
    start = col.start
    plan = tier.with_tier(actions.for_field(start.name, CHANGE_TEXT[change], checklist, scope,
                                            col.unresolved.values(), col.edges),
                          col.nodes.values())
    return FieldImpactResult(
        start=start, nodes=list(col.nodes.values()), edges=list(col.edges.values()),
        unresolved=list(col.unresolved.values()), totalAvailable=len(col.nodes),
        summary=col.summary(text), changeType=change,
        pic=str(start.props["pic"]) if start.props.get("pic") else None, newPic=new_pic,
        counts=counts, checklist=checklist, testScope=scope, actions=plan, verified=col.verified)


def _includers(col: Collector) -> set[str]:
    cb = {e.source for e in col.edges.values() if e.type == "DEFINES"}
    return {e.source for e in col.edges.values() if e.type == "INCLUDES" and e.target in cb}


async def run(**kw: Any) -> FieldImpactResult:
    result: FieldImpactResult | None = None
    async for item in stream(**kw):
        if isinstance(item, FieldImpactResult):
            result = item
    assert result is not None
    return result
