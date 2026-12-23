"""The approval tier (D-077): who has to sign a change off, decided from the action plan and
the nodes the impact reached. Pure, no queries.

  tier 3  controlled  it reaches a field or column marked `sensitive`, or a call couldn't be
                      resolved (nobody knows its full reach yet): change board
  tier 2  review      it reaches BIG_CHANGE or more programs, or a high-risk one: lead review
  tier 1  routine     otherwise: peer review

`sensitive` is an optional node property. Missing means "not sensitive", so data that doesn't
set it (a parser that doesn't know yet) still works.
"""

from __future__ import annotations

from collections.abc import Iterable

from app.models.graph import GraphNode
from app.models.impact import ActionPlan, ApprovalTier

BIG_CHANGE = 10  # programs to change or re-test
HIGH_RISK = 70  # the same cut-off as the "high" risk band (04_precompute.cypher)
TIERS = {1: ("Routine", "Peer review"), 2: ("Review", "Lead or architect review"),
         3: ("Controlled", "Change board")}


def is_sensitive(n: GraphNode) -> bool:
    v = n.props.get("sensitive")
    return v is True or str(v).strip().lower() == "true"


def _names(names: list[str], most: int = 3) -> str:
    shown = ", ".join(names[:most])
    return shown + (f" and {len(names) - most} more" if len(names) > most else "")


def _display(n: GraphNode) -> str:
    table = n.props.get("table")
    return f"{table}.{n.name}" if n.label == "Column" and table else n.name


def decide(plan: ActionPlan, nodes: Iterable[GraphNode]) -> ApprovalTier:
    sensitive = sorted({_display(n) for n in nodes
                        if n.label in ("Field", "Column") and is_sensitive(n)})
    programs = {i.id: i for i in plan.mustChange + plan.mustTest if i.label == "Program"}
    risky = sorted(i.name for i in programs.values() if (i.riskScore or 0) >= HIGH_RISK)
    audit = len(plan.manualAudit)

    controlled, review = [], []
    if sensitive:
        controlled.append(f"Reaches sensitive data ({_names(sensitive)}): changes to it need "
                          "formal sign-off.")
    if audit:
        controlled.append(f"{audit} call{'' if audit == 1 else 's'} couldn't be resolved, so the "
                          "full reach is unknown until a person audits "
                          f"{'it' if audit == 1 else 'them'}.")
    if len(programs) >= BIG_CHANGE:
        review.append(f"{len(programs)} programs to change or re-test ({BIG_CHANGE} or more needs "
                      "a lead's review).")
    if risky:
        review.append(f"{len(risky)} high-risk program{'' if len(risky) == 1 else 's'} (risk "
                      f"{HIGH_RISK}+): {_names(risky)}.")

    level = 3 if controlled else 2 if review else 1
    reasons = controlled + review or [
        f"Small, fully traced change: {len(programs)} program{'' if len(programs) == 1 else 's'}, "
        "none high-risk, nothing sensitive, every call resolved."]
    name, approver = TIERS[level]
    return ApprovalTier(level=level, name=name, approver=approver,  # type: ignore[arg-type]
                        reasons=reasons, sensitive=sensitive)


def with_tier(plan: ActionPlan, nodes: Iterable[GraphNode]) -> ActionPlan:
    plan.tier = decide(plan, nodes)
    return plan
