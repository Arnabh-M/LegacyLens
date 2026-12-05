"""Guided next questions (BUILD_PLAN 12, 13.3 step 5; D-065): 2-3 follow-up chips after a result.

They are built from the result itself: questions about its subject first (but not the one just
answered), then one about the riskiest program it reached, then one about a table it reached.
Every candidate is routed by the keyword rules before it is offered, and only questions that
route to a vetted template, about the intended item, with enough confidence to run at once,
are kept. So clicking a chip never needs the AI and never shows a picker.
"""

from __future__ import annotations

from collections import Counter
from collections.abc import Iterable
from dataclasses import dataclass

from app.models.graph import GraphEdge, GraphNode
from app.nl.linker import NameIndex, link, name_index
from app.nl.router import AUTO_RUN, route

SUGGEST = {  # what you can ask about a thing, by type (phrasings the keyword rules route)
    "Program": ("What does {x} depend on?", "Which programs depend on {x}?",
                "What is affected if {x} changes?", "Which jobs run {x}?"),
    "Field": ("What is affected if {x} changes length?", "Where is {x} used?",
              "Which business rules relate to {x}?"),
    "Table": ("Which programs write {x}?", "Which business rules relate to {x}?",
              "What is affected if {x} changes?"),
    "Copybook": ("Which programs use the {x} copybook?", "What is affected if {x} changes?"),
    "Domain": ("Show the riskiest programs in {x}.", "What are the business rules in {x}?",
               "What programs are in {x}?"),
    "Module": ("What programs are in {x}?", "Show the riskiest programs in {x}.",
               "What does {x} depend on?"),
    "Paragraph": ("What is affected if {x} changes?",),
    "Column": ("Which business rules relate to {x}?", "What is affected if {x} changes?"),
    "BusinessRule": ("What is affected if {x} changes?",),
    "Job": ("What is affected if {x} changes?",),
}

MAX = 3
IMPACT_INTENTS = frozenset({"field_impact", "change_impact"})


@dataclass(frozen=True)
class Subject:
    id: str
    label: str
    name: str


def subject(n: GraphNode | None) -> Subject | None:
    if n is None or n.label in ("System", "Unknown") or n.label not in SUGGEST:
        return None
    # Paragraphs and columns repeat across programs and tables: ask with the owner's name.
    owner = n.props.get("program") or n.props.get("table")
    name = f"{n.name} in {owner}" if n.label == "Paragraph" and owner else n.name
    return Subject(n.id, n.label, name)


def routes_to(question: str, about: str, idx: NameIndex) -> str | None:
    """The template intent the question runs at once, if it is about `about`; else None."""
    found, _ = route(question, link(question, idx))
    if found is None or found.confidence < AUTO_RUN:
        return None
    if not any(c.id == about for _, c in found.entities.values()):
        return None
    return found.intent


async def next_questions(subjects: Iterable[Subject | None], skip: frozenset[str] = frozenset(),
                         asked: str = "") -> list[str]:
    """Up to MAX questions: two about the first subject (skipping the intents in `skip`), then
    one about each further subject."""
    idx = await name_index()
    out: list[str] = []
    for i, s in enumerate(x for x in subjects if x is not None):
        quota = 2 if i == 0 else 1
        for phrase in SUGGEST.get(s.label, ()):
            if quota == 0 or len(out) >= MAX:
                break
            q = phrase.format(x=s.name)
            if q in out or q.lower() == asked.strip().lower():
                continue
            intent = routes_to(q, s.id, idx)
            if intent is None or (i == 0 and intent in skip):
                continue
            out.append(q)
            quota -= 1
    return out


def riskiest(nodes: Iterable[GraphNode], label: str, but: str | None = None) -> GraphNode | None:
    cands = [n for n in nodes if n.label == label and n.id != but]
    return max(cands, key=lambda n: (int(n.props.get("riskScore") or 0), n.name), default=None) \
        if cands else None


def busiest(nodes: Iterable[GraphNode], edges: Iterable[GraphEdge], label: str,
            but: str | None = None) -> GraphNode | None:
    """The node of this label with the most links in the result (ties: by name)."""
    pool = {n.id: n for n in nodes if n.label == label and n.id != but}
    hits = Counter(x for e in edges for x in (e.source, e.target) if x in pool)
    if not pool:
        return None
    best = max(pool, key=lambda i: (hits[i], pool[i].name))
    return pool[best]


async def for_result(start: GraphNode | None, nodes: list[GraphNode], edges: list[GraphEdge],
                     skip: frozenset[str] = frozenset(), asked: str = "") -> list[str]:
    anchor = start.id if start else None
    return await next_questions(
        [subject(start), subject(riskiest(nodes, "Program", anchor)),
         subject(busiest(nodes, edges, "Table", anchor))], skip, asked)
