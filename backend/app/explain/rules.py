"""Rule-based explainer (BUILD_PLAN 12 "No-LLM fallback"): the same shape as the AI explanation,
written from the graph by fixed sentences, so the panel works with no key or when the AI fails.
Every sentence cites the items it is built from, exactly like the AI's must.
"""

from __future__ import annotations

from collections import defaultdict

from app.explain.context import Context
from app.models.explain import EvidenceRef, Sentence, Wording
from app.models.graph import GraphEdge, GraphNode

# (type, direction from the focus) -> (business wording, developer wording)
VERBS: dict[tuple[str, str], tuple[str, str]] = {
    ("CALLS", "in"): ("is used by", "is CALLed by"),
    ("CALLS", "out"): ("hands work to", "CALLs"),
    ("READS", "out"): ("reads data from", "READs table(s)"),
    ("READS", "in"): ("is read by", "is READ by"),
    ("WRITES", "out"): ("updates", "WRITEs table(s)"),
    ("WRITES", "in"): ("is updated by", "is WRITTEN by"),
    ("INCLUDES", "out"): ("shares record layouts from", "COPYs copybook(s)"),
    ("INCLUDES", "in"): ("is shared with", "is COPYed by"),
    ("DEFINES", "out"): ("defines the data items", "defines field(s)"),
    ("DEFINES", "in"): ("is defined in the record layout", "is defined in copybook"),
    ("MAPS_TO", "out"): ("is stored in", "maps to DB2 column(s)"),
    ("MAPS_TO", "in"): ("stores the data item", "is mapped from field(s)"),
    ("USES_FIELD", "out"): ("works with the data items", "uses field(s)"),
    ("USES_FIELD", "in"): ("is used in the steps", "is used by paragraph(s)"),
    ("GOVERNS", "out"): ("applies to", "governs"),
    ("GOVERNS", "in"): ("must follow the business rules", "is governed by rule(s)"),
    ("IMPLEMENTED_IN", "out"): ("is carried out in", "is implemented in paragraph(s)"),
    ("IMPLEMENTED_IN", "in"): ("carries out the business rules", "implements rule(s)"),
    ("RUNS", "in"): ("is run by the scheduled jobs", "is run by JCL job(s)"),
    ("RUNS", "out"): ("runs", "runs program(s)"),
    ("INVOKES", "in"): ("is started from the screens", "is started by CICS transaction(s)"),
    ("INVOKES", "out"): ("starts", "invokes program(s)"),
    ("CONTAINS", "out"): ("is made of", "contains"),
    ("CONTAINS", "in"): ("belongs to", "is contained in"),
    ("HAS_COLUMN", "out"): ("has the columns", "has column(s)"),
    ("HAS_COLUMN", "in"): ("is a column of", "is a column of"),
    ("DEPENDS_ON", "out"): ("depends on", "depends on module(s)"),
    ("DEPENDS_ON", "in"): ("is depended on by", "is depended on by module(s)"),
    ("HAS_MODULE", "out"): ("has the program groups", "has module(s)"),
    ("HAS_MODULE", "in"): ("is part of the business area", "is in domain"),
    ("HAS_DOMAIN", "out"): ("has the business areas", "has domain(s)"),
    ("HAS_DOMAIN", "in"): ("is part of", "is in system"),
}
ORDER = ("INVOKES", "RUNS", "CALLS", "READS", "WRITES", "MAPS_TO", "DEFINES", "GOVERNS",
         "IMPLEMENTED_IN", "INCLUDES", "USES_FIELD", "DEPENDS_ON", "HAS_COLUMN", "CONTAINS",
         "HAS_MODULE", "HAS_DOMAIN")
PLAIN = {"Program": "program", "Paragraph": "step (paragraph)",
         "Copybook": "shared record layout", "Field": "data item", "Table": "database table",
         "Column": "column", "BusinessRule": "business rule", "Job": "scheduled job",
         "Transaction": "screen transaction",
         "Module": "program group", "Domain": "business area", "System": "system",
         "Unknown": "unresolved target"}
FACTOR = {"riskFanIn": "how many programs call it", "riskFanOut": "how many programs it calls",
          "riskDepth": "how deep its call chain goes", "riskRules": "how many rules it touches",
          "riskSharedWrites": "tables it shares with other writers",
          "riskUnresolved": "calls that can't be resolved"}


def _names(nodes: list[GraphNode], most: int = 4) -> str:
    names = [n.name for n in nodes[:most]]
    if not names:
        return ""
    return ", ".join(names[:-1]) + (" and " if len(names) > 1 else "") + names[-1]


def _intro(n: GraphNode, ref: EvidenceRef, w: Wording) -> Sentence:
    p = n.props
    where = " › ".join(str(p[k]) for k in ("domain", "module") if p.get(k))
    if n.label == "Program":
        kind = str(p.get("type", ""))
        if w == "business" and p.get("summary"):
            return Sentence(text=f"{n.name}: {p['summary']}", evidence=[ref])
        text = (f"{n.name} is an {kind} program" if kind.startswith(("a", "e", "i", "o", "u"))
                else f"{n.name} is a {kind} program")
        if w == "developer" and p.get("file"):
            text += f" ({p['file']}, {p.get('loc', '?')} lines)"
        return Sentence(text=f"{text}{' in ' + where if where else ''}.", evidence=[ref])
    if n.label == "Field":
        pic = f" ({p['pic']})" if w == "developer" and p.get("pic") else \
            f" of {p['length']} characters" if p.get("length") else ""
        return Sentence(text=f"{n.name} is a {PLAIN['Field']}{pic} in the record layout "
                             f"{p.get('copybook', '?')}.", evidence=[ref])
    if n.label == "BusinessRule" and p.get("text"):
        return Sentence(text=f"{n.name} is a business rule: {p['text']}", evidence=[ref])
    plain = PLAIN.get(n.label, n.label.lower()) if w == "business" else n.label
    desc = p.get("description") or p.get("summary")
    extra = f": {desc}" if desc else (f" in {where}" if where else "")
    return Sentence(text=f"{n.name} is a {plain}{extra}.", evidence=[ref])


def _risks(ctx: Context, focus: GraphNode | None, w: Wording) -> list[Sentence]:
    out: list[Sentence] = []
    nref = ctx.node_ref
    unresolved = [r for r in ctx.refs.values() if r.kind == "edge" and r.confidence == "unresolved"]
    inferred = [r for r in ctx.refs.values() if r.kind == "edge" and r.confidence == "inferred"]
    high = [n for n in ctx.nodes.values() if n.props.get("riskBand") == "high"]
    if focus is not None and focus.props.get("riskScore") is not None:
        p = focus.props
        top = max(FACTOR, key=lambda k: float(p.get(k, 0) or 0))
        out.append(Sentence(
            text=f"Change risk is {p['riskScore']} of 100 ({p.get('riskBand', '?')}); the "
                 f"biggest factor is {FACTOR[top]}.", evidence=[ctx.refs[nref[focus.id]]]))
    elif high:
        out.append(Sentence(text=f"{_names(high)} {'is' if len(high) == 1 else 'are'} high "
                                 f"risk to change.",
                            evidence=[ctx.refs[nref[n.id]] for n in high[:4]]))
    if unresolved:
        how = "calls whose target is only known when it runs" if w == "business" else \
            "dynamic CALLs that static analysis can't resolve"
        out.append(Sentence(text=f"{len(unresolved)} {how}: the real impact may be larger "
                                 f"than shown.", evidence=unresolved[:4]))
    if inferred:
        out.append(Sentence(text=f"{len(inferred)} of the links shown are inferred, not certain: "
                                 f"confirm them before relying on them.", evidence=inferred[:4]))
    return out


def explain_rules(ctx: Context, w: Wording) -> tuple[list[Sentence], list[Sentence]]:
    nref = ctx.node_ref
    summary: list[Sentence] = []
    if ctx.focus is not None:
        focus = ctx.focus
        summary.append(_intro(focus, ctx.refs[nref[focus.id]], w))
        groups: dict[tuple[str, str], list[tuple[GraphEdge, GraphNode]]] = defaultdict(list)
        for e in ctx.edges:
            out = e.source == focus.id
            other = ctx.nodes.get(e.target if out else e.source)
            if other is not None:
                groups[(e.type, "out" if out else "in")].append((e, other))
        for key in sorted(groups, key=lambda k: (ORDER.index(k[0]) if k[0] in ORDER else 99,
                                                 k[1])):
            pairs = groups[key]
            verb = VERBS.get(key, (key[0].lower(), key[0]))[0 if w == "business" else 1]
            total = ctx.totals.get(key, len(pairs))
            names = _names([o for _, o in pairs])
            more = f" ({total} in total)" if total > len(pairs) else ""
            eref = ctx.edge_ref
            ev = [ctx.refs[eref[e.id]] for e, _ in pairs[:4]]
            if w == "developer":
                lines = [e.evidence for e, _ in pairs[:2] if e.evidence]
                more += f" [{', '.join(lines)}]" if lines else ""
            summary.append(Sentence(text=f"It {verb} {names}{more}.", evidence=ev))
            if len(summary) >= 6:
                break
        return summary, _risks(ctx, focus, w)
    counts: dict[str, int] = defaultdict(int)
    for n in ctx.nodes.values():
        counts[PLAIN.get(n.label, n.label) if w == "business" else n.label] += 1
    parts = ", ".join(f"{c} {k}{'' if c == 1 else 's'}" for k, c in
                      sorted(counts.items(), key=lambda x: -x[1]))
    first = list(ctx.nodes.values())[:4]
    summary.append(Sentence(text=f"This answer has {parts}.",
                            evidence=[ctx.refs[nref[n.id]] for n in first]))
    ranked = sorted((n for n in ctx.nodes.values() if n.props.get("riskScore") is not None),
                    key=lambda n: -int(n.props["riskScore"]))
    if ranked:
        top = ranked[0]
        summary.append(Sentence(text=f"The riskiest is {top.name} ({top.props['riskScore']} of "
                                     f"100).", evidence=[ctx.refs[nref[top.id]]]))
    types: dict[str, int] = defaultdict(int)
    for e in ctx.edges:
        types[e.type] += 1
    if types:
        links = ", ".join(f"{c} {t}" for t, c in sorted(types.items(), key=lambda x: -x[1]))
        summary.append(Sentence(text=f"They are linked by {len(ctx.edges)} relationships "
                                     f"({links}).",
                                evidence=[r for r in ctx.refs.values() if r.kind == "edge"][:4]))
    return summary, _risks(ctx, None, w)
