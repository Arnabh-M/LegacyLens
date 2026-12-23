"""The approval tier (D-077), pure: no database needed."""

from __future__ import annotations

from app.impact.tier import decide, is_sensitive
from app.models.graph import GraphNode
from app.models.impact import ActionItem, ActionPlan


def prog(name: str, risk: int = 30) -> ActionItem:
    return ActionItem(id=f"Program:{name}", name=name, label="Program", reason="r", riskScore=risk)


def node(label: str, name: str, **props: object) -> GraphNode:
    return GraphNode(id=f"{label}:{name}", label=label, name=name, props=props)


AUDIT = ActionItem(id="Unknown:1", name="A → CALL X", label="Unknown", reason="r",
                   confidence="unresolved")


def test_small_clean_change_is_routine() -> None:
    t = decide(ActionPlan(mustChange=[prog("A")], mustTest=[prog("B")]), [node("Field", "F")])
    assert (t.level, t.name, t.approver) == (1, "Routine", "Peer review")
    assert t.sensitive == [] and "2 programs" in t.reasons[0]


def test_many_or_high_risk_programs_need_review() -> None:
    many = decide(ActionPlan(mustTest=[prog(f"P{i}") for i in range(10)]), [])
    assert many.level == 2 and "10 programs" in many.reasons[0]
    risky = decide(ActionPlan(mustChange=[prog("A", 78)]), [])
    assert risky.level == 2 and risky.approver == "Lead or architect review"
    assert "A" in risky.reasons[0]


def test_sensitive_data_or_unresolved_calls_are_controlled() -> None:
    nodes = [node("Field", "CUST-ACCT-NO", sensitive=True),
             node("Column", "cust_acct_no", table="CUST_MASTER", sensitive="true"),
             node("Program", "X", sensitive=True)]  # only fields and columns count
    t = decide(ActionPlan(mustChange=[prog("A", 78)], manualAudit=[AUDIT]), nodes)
    assert (t.level, t.approver) == (3, "Change board")
    assert t.sensitive == ["CUST-ACCT-NO", "CUST_MASTER.cust_acct_no"]
    # tier-3 reasons first, then the tier-2 one that also applies
    assert [r.split(" ")[0] for r in t.reasons] == ["Reaches", "1", "1"]
    assert decide(ActionPlan(manualAudit=[AUDIT]), []).level == 3


def test_missing_or_false_sensitive_means_not_sensitive() -> None:
    assert not is_sensitive(node("Field", "F"))
    assert not is_sensitive(node("Field", "F", sensitive=False))
    assert not is_sensitive(node("Field", "F", sensitive="false"))
    assert is_sensitive(node("Field", "F", sensitive=" TRUE "))
