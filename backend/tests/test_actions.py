"""The traffic-light action plan (D-076), pure: no database needed."""

from __future__ import annotations

from app.impact.actions import confidence, for_field, for_generic
from app.models.graph import GraphEdge, GraphNode, UnresolvedCall
from app.models.impact import ChecklistItem, ScopeItem


def edge(i: str, s: str, t: str, conf: str = "certain", typ: str = "CALLS",
         ev: str = "") -> GraphEdge:
    return GraphEdge(id=i, type=typ, source=s, target=t, confidence=conf, evidence=ev)  # type: ignore[arg-type]


def item(pid: str, tag: str, conf: str = "certain") -> ChecklistItem:
    return ChecklistItem(id=pid, name=pid.split(":")[1], tag=tag, reason="r", usesField=True,  # type: ignore[arg-type]
                         evidence=[f"{pid}.cbl:10"], confidence=conf, riskScore=50)  # type: ignore[arg-type]


CALL = UnresolvedCall(edgeId="e9", from_="ACCTUPD", hint="CALL WS-PGM-NAME", kind="dynamic_call",
                      evidence="ACCTUPD.cbl:212")


def test_confidence_rounds_down_and_is_100_without_links() -> None:
    assert confidence([]) == (0, 0, 100)
    edges = [edge(str(i), "a", "b") for i in range(199)] + [edge("x", "a", "b", "unresolved")]
    assert confidence(edges) == (199, 200, 99)  # 99.5% never shows as 100


def test_field_plan_regroups_checklist_scope_and_unresolved() -> None:
    edges = {"e1": edge("e1", "Job:NIGHTLY", "Program:A", typ="RUNS", ev="NIGHTLY.jcl:4"),
             "e9": edge("e9", "Program:A", "Unknown:1", "unresolved")}
    plan = for_field("CUST-ACCT-NO", "a length change",
                     [item("Program:A", "must_change"), item("Program:B", "must_test"),
                      item("Program:C", "safe", "inferred")],
                     [ScopeItem(id="Job:NIGHTLY", name="NIGHTLY", label="Job", schedule="daily",
                                programs=["A"])], [CALL], edges)
    assert [i.name for i in plan.mustChange] == ["A"]
    assert [i.name for i in plan.mustTest] == ["B", "NIGHTLY"]
    assert plan.mustTest[1].evidence == ["NIGHTLY.jcl:4"] and "daily" in plan.mustTest[1].reason
    assert [i.name for i in plan.safe] == ["C"] and plan.safe[0].confidence == "inferred"
    audit = plan.manualAudit[0]
    assert audit.id == "Unknown:1" and audit.confidence == "unresolved"
    assert audit.evidence == ["ACCTUPD.cbl:212"]
    assert set(plan.rules) == {"must_change", "must_test", "safe", "manual_audit"}
    assert (plan.certainLinks, plan.totalLinks, plan.confidencePct) == (1, 2, 50)


def test_generic_plan_changes_the_start_tests_code_reached_and_never_guesses_safe() -> None:
    start = GraphNode(id="Program:A", label="Program", name="A", props={"riskScore": 78}, hop=0)
    nodes = [start,
             GraphNode(id="Program:B", label="Program", name="B", hop=1, direction="upstream"),
             GraphNode(id="Job:J", label="Job", name="J", hop=2, direction="upstream"),
             GraphNode(id="Table:T", label="Table", name="T", hop=1, direction="downstream"),
             GraphNode(id="Program:C", label="Program", name="C", hop=1, direction="downstream")]
    edges = {"1": edge("1", "Program:B", "Program:A", "inferred", ev="B.cbl:5"),
             "2": edge("2", "Job:J", "Program:B", typ="RUNS"),
             "3": edge("3", "Program:A", "Program:C")}
    plan = for_generic(start, nodes, edges, [], 2)
    assert [(i.name, i.riskScore) for i in plan.mustChange] == [("A", 78)]
    assert [i.name for i in plan.mustTest] == ["B", "C", "J"]  # by hop, then name; no tables
    b = plan.mustTest[0]
    assert b.evidence == ["B.cbl:5"] and "Depends on A" in b.reason
    assert b.confidence == "certain"  # B also has a certain RUNS link from the job
    assert plan.safe == [] and plan.manualAudit == [] and plan.basis == "generic"
    assert "2 hops" in plan.rules["must_test"]
