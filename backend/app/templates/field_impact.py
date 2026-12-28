"""field_impact and change_impact: "what is affected if X changes". Both run the Phase 4 impact
engine (field mode for a data item, the generic traversal for anything else), so the Ask answer
and the impact map always agree. The card shows the engine's real queries (D-043)."""

from __future__ import annotations

from typing import Any

from app.impact import field, traversal
from app.models.ask import AnswerRow, AskAnswer
from app.models.graph import GraphNode
from app.models.impact import FieldImpactResult, ImpactResult
from app.templates.base import Names, Param, Template

CHANGES = ("length", "type", "rename", "delete")
CHANGE_WORDS = {"length": "changes length", "type": "changes type", "rename": "is renamed",
                "delete": "is removed"}
TRACEABLE = ("Program", "Paragraph", "Copybook", "Table", "Column", "BusinessRule", "Job",
             "Transaction", "Module")
TAG_WORDS = {"must_change": "Must change", "must_test": "Must test", "safe": "Safe"}
ROLE_NOTES = {"Copybook": "Defines the data item", "Column": "Stores the data item",
              "Table": "Holds a column the data item is stored in",
              "BusinessRule": "Governs the data item, its tables, or code that uses it",
              "Job": "Runs an affected program", "Transaction": "Starts an affected program",
              "Unknown": "A call from an affected program that we couldn't resolve"}


def _answer(intent: str, title: str, r: ImpactResult, params: dict[str, Any],
            cypher: str) -> AskAnswer:
    field_mode = isinstance(r, FieldImpactResult)
    tags = {c.id: f"{TAG_WORDS[c.tag]}: {c.reason}"
            for c in r.checklist} if isinstance(r, FieldImpactResult) else {}

    def note(n: GraphNode) -> str:
        if field_mode:
            return tags.get(n.id) or ROLE_NOTES.get(n.label, "")
        hop = n.hop or 0
        return f"{(n.direction or 'downstream').capitalize()}, {hop} hop{'s' * (hop != 1)} away"

    nodes = sorted((n for n in r.nodes if n.id != r.start.id),
                   key=lambda n: (n.hop or 0, -(n.props.get("riskScore") or 0), n.name))
    rows = [AnswerRow(id=n.id, label=n.label, name=n.name, hop=n.hop or 0, note=note(n),
                      riskScore=n.props.get("riskScore")) for n in nodes]
    return AskAnswer(intent=intent, title=title, anchor=r.start, answerSummary=r.summary.text,
                     nodes=r.nodes, edges=r.edges, unresolved=r.unresolved, rows=rows,
                     truncated=r.truncated, totalAvailable=r.totalAvailable, cypher=cypher,
                     params=params, runAs="impact")


# ---------------------------------------------------------------------------------- field mode
FIELD_CYPHER = "\n\n".join(f"// {what}\n{q}" for what, q in field.QUERIES)


async def run_field(p: dict[str, Any]) -> AskAnswer:
    r = await field.run(node_id=p["id"], change=p["change"], new_pic=p.get("newPic") or None,
                        include_inferred=True, max_depth=3)
    return _answer("field_impact", FIELD.title, r, p, FIELD_CYPHER)


def describe_field(p: dict[str, Any], name: Names) -> str:
    to = f" (to PIC {p['newPic']})" if p.get("newPic") else ""
    return (f"Trace what is affected if the data item {name(p['id'])} "
            f"{CHANGE_WORDS[p['change']]}{to}: the copybook that defines it, every program that "
            f"includes it (split into those that use the field and those that only include it), "
            f"the mapped columns and tables/data stores it is stored in, the business rules on "
            f"them, and the batch jobs that run the affected programs. Up to 3 hops.")


FIELD = Template(
    intent="field_impact", title="What breaks if a data item changes",
    params=(Param("id", "entity", "Data item", labels=("Field",)),
            Param("change", "enum", "Kind of change", default="length", options=CHANGES),
            Param("newPic", "text", "New PIC", default="", required=False,
                  pattern=r"[A-Za-z0-9() .,+\-]{0,40}")),
    examples=("What is affected if CUST-ACCT-NO changes length?",
              "What breaks if I rename CUST-ACCT-NO?",
              "What is affected if ACCT-BAL-AMT changes to S9(15)V99?"),
    describe=describe_field, cypher=lambda p: FIELD_CYPHER,
    summarize=lambda a, p, name: a.answerSummary, anchor="id", run_as="impact",
    execute=run_field)


# ---------------------------------------------------------------------------------- generic
def change_cypher(p: dict[str, Any]) -> str:
    label = p["id"].split(":", 1)[0]
    dirs = {"up": ("up",), "down": ("down",), "both": ("down", "up")}[p["direction"]]
    parts = []
    for d in dirs:
        steps = (traversal.DOWN if d == "down" else traversal.UP).get(label, [])
        if steps:
            parts.append(f"// hop 1, {traversal.NAMES[d]}. The same query shape then runs once "
                         f"per hop for each kind of item reached, up to {p['depth']} hops.\n"
                         + traversal.step_query(label, steps))
    return "\n\n".join(parts) or f"// Nothing can be traced from a {label}."


async def run_change(p: dict[str, Any]) -> AskAnswer:
    r = await traversal.run(p["id"], p["direction"], p["depth"], (), True, 140)
    return _answer("change_impact", CHANGE.title, r, p, change_cypher(p))


def describe_change(p: dict[str, Any], name: Names) -> str:
    where = {"both": "what it affects (downstream) and what it depends on (upstream)",
             "down": "what it affects (downstream)", "up": "what it depends on (upstream)"}
    return (f"Trace the impact of changing {name(p['id'])}: {where[p['direction']]}, "
            f"up to {p['depth']} hops, including inferred links, and list the calls we couldn't "
            f"resolve.")


CHANGE = Template(
    intent="change_impact", title="Impact of a change",
    params=(Param("id", "entity", "Component", labels=TRACEABLE),
            Param("direction", "enum", "Direction", default="both", options=("up", "both", "down")),
            Param("depth", "int", "Hops", default=3, lo=1, hi=5)),
    examples=("What is affected if ACCTUPD changes?", "What breaks if CUST_MASTER changes?"),
    describe=describe_change, cypher=change_cypher,
    summarize=lambda a, p, name: a.answerSummary, anchor="id", run_as="impact",
    execute=run_change)
