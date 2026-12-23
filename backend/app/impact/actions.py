"""The traffic-light action plan (D-076): what to change, what to test, what is safe, and what a
person has to audit by hand. Pure: it only regroups what an impact result already holds, so the
counts always agree with the checklist, the test scope and the unresolved list.
"""

from __future__ import annotations

from collections.abc import Iterable

from app.models.graph import GraphEdge, GraphNode, UnresolvedCall
from app.models.impact import ActionItem, ActionPlan, Bucket, ChecklistItem, ScopeItem

RUNS_CODE = ("Program", "Job", "Transaction")  # what can be re-tested in generic mode
AUDIT_RULE = ("Calls whose target is chosen at run time. We can't follow them, so they may "
              "reach more than the map shows: check each one in the source.")


def confidence(edges: Iterable[GraphEdge]) -> tuple[int, int, int]:
    """(certain, total, percent certain). Rounded down, and 100 when there are no links."""
    conf = [e.confidence for e in edges]
    certain, total = conf.count("certain"), len(conf)
    return certain, total, (certain * 100 // total) if total else 100


def audit_items(unresolved: Iterable[UnresolvedCall], edges: dict[str, GraphEdge]
                ) -> list[ActionItem]:
    """One manual-audit line per call we couldn't resolve; clicking it selects the `?` node."""
    out = []
    for u in unresolved:
        edge = edges.get(u.edgeId)
        out.append(ActionItem(
            id=edge.target if edge else u.edgeId, name=f"{u.from_} → {u.hint}", label="Unknown",
            reason=f"{u.from_} makes a {u.kind.replace('_', ' ')}: the target is decided at run "
                   "time. Find the real target in the source.",
            evidence=[u.evidence] if u.evidence else [], confidence="unresolved"))
    return out


def _plan(basis: str, buckets: dict[Bucket, list[ActionItem]], rules: dict[Bucket, str],
          edges: dict[str, GraphEdge]) -> ActionPlan:
    certain, total, pct = confidence(edges.values())
    return ActionPlan(basis=basis, mustChange=buckets["must_change"],  # type: ignore[arg-type]
                      mustTest=buckets["must_test"], safe=buckets["safe"],
                      manualAudit=buckets["manual_audit"], rules=rules, certainLinks=certain,
                      totalLinks=total, confidencePct=pct)


def for_field(field: str, change_text: str, checklist: list[ChecklistItem],
              scope: list[ScopeItem], unresolved: Iterable[UnresolvedCall],
              edges: dict[str, GraphEdge]) -> ActionPlan:
    """Field mode: the checklist tags decide red/amber/green; the test scope adds the jobs and
    screen actions to re-run (amber); unresolved calls go to manual audit."""
    buckets: dict[Bucket, list[ActionItem]] = {
        "must_change": [], "must_test": [], "safe": [], "manual_audit": []}
    for c in checklist:
        buckets[c.tag].append(ActionItem(  # type: ignore[index]
            id=c.id, name=c.name, label="Program", reason=c.reason, evidence=c.evidence,
            confidence=c.confidence, riskScore=c.riskScore))
    for s in scope:
        ev = [e.evidence for e in edges.values()
              if e.source == s.id and e.type in ("RUNS", "INVOKES") and e.evidence][:1]
        what = "batch job" if s.label == "Job" else "screen action"
        when = f" ({s.schedule})" if s.schedule else ""
        buckets["must_test"].append(ActionItem(
            id=s.id, name=s.name, label=s.label, evidence=ev,
            reason=f"This {what}{when} runs {', '.join(s.programs)}: re-run it after the change."))
    buckets["manual_audit"] = audit_items(unresolved, edges)
    rules: dict[Bucket, str] = {
        "must_change": f"Programs whose paragraphs read or write {field}: edit them for "
                       f"{change_text}, then test.",
        "must_test": "No edit expected: programs that only include the copybook or use the "
                     "changed tables (recompile and re-test), and every batch job or screen "
                     "action that starts an affected program (re-run).",
        "safe": "Programs that only touch a table this change can't reach (a rename keeps the "
                "database column as it is).",
        "manual_audit": AUDIT_RULE,
    }
    return _plan("field", buckets, rules, edges)


def for_generic(start: GraphNode, nodes: Iterable[GraphNode], edges: dict[str, GraphEdge],
                unresolved: Iterable[UnresolvedCall], max_hop: int) -> ActionPlan:
    """Generic mode: the item you picked is what changes; every program, batch job and screen
    action reached runs code that touches it, so it is re-tested. Nothing is marked safe:
    a dependency trace can't prove that (field mode can)."""
    touching: dict[str, list[GraphEdge]] = {}
    for e in edges.values():
        touching.setdefault(e.source, []).append(e)
        touching.setdefault(e.target, []).append(e)
    reached = sorted((n for n in nodes if n.id != start.id and n.label in RUNS_CODE and n.hop),
                     key=lambda n: (n.hop or 0, -(n.props.get("riskScore") or 0), n.name))
    test = []
    for n in reached:
        links = touching.get(n.id, [])
        away = f"{n.hop} hop{'' if n.hop == 1 else 's'} away"
        reason = (f"Depends on {start.name} ({away}): re-test it after the change."
                  if n.direction == "upstream" else
                  f"{start.name} reaches it ({away}): re-test it after the change.")
        test.append(ActionItem(
            id=n.id, name=n.name, label=n.label, reason=reason,
            evidence=[e.evidence for e in links if e.evidence][:1],
            confidence="inferred" if links and all(e.confidence == "inferred" for e in links)
            else "certain", riskScore=n.props.get("riskScore")))
    risk = start.props.get("riskScore")
    buckets: dict[Bucket, list[ActionItem]] = {
        "must_change": [ActionItem(id=start.id, name=start.name, label=start.label,
                                   reason="The item you are changing.",
                                   riskScore=risk if isinstance(risk, int) else None)],
        "must_test": test, "safe": [], "manual_audit": audit_items(unresolved, edges)}
    rules: dict[Bucket, str] = {
        "must_change": "The item you picked.",
        "must_test": f"Programs, batch jobs and screen actions reached within {max_hop} "
                     f"hop{'' if max_hop == 1 else 's'}: they run code linked to it.",
        "safe": "A dependency trace can't prove anything safe. Start from a field for a full "
                "change plan that can.",
        "manual_audit": AUDIT_RULE,
    }
    return _plan("generic", buckets, rules, edges)
