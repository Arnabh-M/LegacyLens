"""Knowledge cards for the Cards lens (BUILD_PLAN 13.2, D-059): one plain-language card per item.

A card = purpose + up to 6 sections. Sections are the item's relationships grouped by type and
direction ("Reads (inputs)": CUST_MASTER, STMT_HDR), plus a few derived ones that skip the
paragraph level, because people think "ACCTUPD uses CUST-ACCT-NO", not "paragraph 2200 of
ACCTUPD uses it". One query per label in the request; labels come from the allow-list.
"""

from __future__ import annotations

from collections import defaultdict
from typing import Any

from app.db.cache import cached
from app.db.driver import run_read
from app.db.graphio import parse_id
from app.models.lenses import CardSection, ComponentCard

MAX_ITEMS = 6
MAX_SECTIONS = 6

TITLES = {
    "CALLS:out": "Calls (hands work to)", "CALLS:in": "Called by",
    "READS:out": "Reads (inputs)", "READS:in": "Read by",
    "WRITES:out": "Writes (outputs)", "WRITES:in": "Written by",
    "RUNS:in": "Started by jobs", "RUNS:out": "Runs programs",
    "INVOKES:in": "Started by transactions (CICS)", "INVOKES:out": "Starts program",
    "INCLUDES:out": "Shared layouts (copybooks)", "INCLUDES:in": "Included by programs",
    "DEFINES:out": "Data items (fields)", "DEFINES:in": "Defined in (copybook)",
    "MAPS_TO:out": "Stored in (column)", "MAPS_TO:in": "Holds data item (field)",
    "HAS_COLUMN:out": "Columns", "HAS_COLUMN:in": "In table",
    "GOVERNS:in": "Business rules", "GOVERNS:out": "Applies to",
    "IMPLEMENTED_IN:out": "Implemented in steps (paragraphs)",
    "IMPLEMENTED_IN:in": "Business rules",
    "USES_FIELD:out": "Uses data items (fields)", "USES_FIELD:in": "Used in steps (paragraphs)",
    "DEPENDS_ON:out": "Depends on modules", "DEPENDS_ON:in": "Modules that depend on it",
    "HAS_MODULE:out": "Modules", "HAS_MODULE:in": "Business area",
    "HAS_DOMAIN:out": "Business areas", "HAS_DOMAIN:in": "System",
    "CONTAINS:out": "Contains", "CONTAINS:in": "Part of",
    "Module/CONTAINS:out": "Programs", "Program/CONTAINS:out": "Steps (paragraphs)",
    "Program/CONTAINS:in": "In module", "Paragraph/CONTAINS:in": "In program",
    "derived:fields": "Data items it uses (fields)", "derived:rules": "Business rules",
    "Field/derived:programs": "Used by programs",
    "BusinessRule/derived:programs": "Implemented in programs",
}

# Which sections come first, per label (the rest follow in name order, up to MAX_SECTIONS).
ORDER = {
    "Program": ["READS:out", "WRITES:out", "derived:fields", "derived:rules", "RUNS:in",
                "INVOKES:in", "CALLS:in", "CALLS:out", "INCLUDES:out"],
    "Field": ["DEFINES:in", "derived:programs", "MAPS_TO:out", "GOVERNS:in"],
    "Table": ["READS:in", "WRITES:in", "GOVERNS:in", "HAS_COLUMN:out"],
    "Column": ["HAS_COLUMN:in", "MAPS_TO:in"],
    "BusinessRule": ["GOVERNS:out", "derived:programs", "IMPLEMENTED_IN:out"],
    "Job": ["RUNS:out"],
    "Transaction": ["INVOKES:out"],
    "Copybook": ["DEFINES:out", "INCLUDES:in"],
    "Module": ["HAS_MODULE:in", "CONTAINS:out", "DEPENDS_ON:out", "DEPENDS_ON:in"],
    "Domain": ["HAS_MODULE:out"],
    "Paragraph": ["CONTAINS:in", "USES_FIELD:out", "IMPLEMENTED_IN:in", "CALLS:out"],
    "Unknown": ["CALLS:in"],
}

# Links that skip the paragraph level. Fixed query text: nothing here comes from a request.
DERIVED = {
    "Program": {
        "derived:fields": "[(n)-[:CONTAINS]->(:Paragraph)-[:USES_FIELD]->(x:Field) | x.name]",
        "derived:rules": "[(x:BusinessRule)-[:IMPLEMENTED_IN]->(:Paragraph)<-[:CONTAINS]-(n)"
                         " | x.name] + [(n)-[:READS|WRITES]->(:Table)<-[:GOVERNS]-"
                         "(x:BusinessRule) | x.name]",
    },
    "Field": {
        "derived:programs": "[(n)<-[:USES_FIELD]-(:Paragraph)<-[:CONTAINS]-(x:Program)"
                            " | x.name]",
    },
    "BusinessRule": {
        "derived:programs": "[(n)-[:IMPLEMENTED_IN]->(:Paragraph)<-[:CONTAINS]-(x:Program)"
                            " | x.name]",
    },
}

# The business area of things that have none of their own: from what they belong to.
AREA = {
    "Domain": "n.name",  # a business area is its own area
    "Field": "head([(n)<-[:DEFINES]-(x:Copybook) | x.domain])",
    "Column": "head([(x:Table)-[:HAS_COLUMN]->(n) | x.domain])",
    "Paragraph": "head([(x:Program)-[:CONTAINS]->(n) | x.domain])",
    "Job": "head([(n)-[:RUNS]->(x:Program) | x.domain])",
    "Transaction": "head([(n)-[:INVOKES]->(x:Program) | x.domain])",
    "Unknown": "head([(x:Program)-[:CALLS]->(n) | x.domain])",
}

GROUPS = """
CALL (n) {
  MATCH (n)-[r]-(m)
  WITH type(r) AS t, CASE WHEN startNode(r) = n THEN 'out' ELSE 'in' END AS d, m,
       CASE WHEN m:Column THEN m.table + '.' + m.name
            WHEN m:Paragraph AND NOT n:Program THEN m.program + '.' + m.name
            ELSE m.name END AS nm
  ORDER BY coalesce(m.riskScore, -1) DESC, nm
  WITH t, d, collect(DISTINCT nm) AS names
  RETURN collect({key: t + ':' + d, total: size(names), items: names[..$max]}) AS groups
}"""


def title(label: str, key: str) -> str:
    return TITLES.get(f"{label}/{key}") or TITLES.get(key) or key.replace(":", " ").lower()


def purpose(label: str, p: dict[str, Any]) -> str:
    """What the item is, in one sentence: its own description, or built from its properties."""
    for k in ("summary", "text", "description"):
        if p.get(k):
            return str(p[k])
    match label:
        case "Field":
            pic = str(p.get("pic", "?"))
            pic = pic if pic.upper().startswith("PIC") else f"PIC {pic}"
            return (f"Data item (level {p.get('level', '?')}), {pic}, "
                    f"in copybook {p.get('copybook', '?')}.")
        case "Table":
            schema = str(p.get("schema", "")).strip()
            upper = schema.upper()
            area = str(p.get("domain", "?")).capitalize()
            if upper == "VSAM":
                return f"VSAM dataset {p.get('name')} in the {area} area."
            if upper == "FILE":
                return f"Sequential file {p.get('name')} in the {area} area."
            prefix = f"{schema}." if schema else ""
            return f"Table {prefix}{p.get('name')} in the {area} area."
        case "Column":
            return f"Column of table {p.get('table', '?')}, type {p.get('type', '?')}."
        case "Job":
            return f"Batch job (JCL member {p.get('member', '?')}), runs " \
                   f"{str(p.get('schedule', 'on demand')).lower()}."
        case "Copybook":
            return f"Shared record layout (copybook {p.get('file', p.get('name'))})."
        case "Paragraph":
            return f"Step of program {p.get('program', '?')}, lines {p.get('startLine', '?')}" \
                   f"–{p.get('endLine', '?')}."
        case "Unknown":
            return f"A dynamic call that couldn't be resolved: {p.get('reason', 'unknown target')}."
    return label


def _capital(s: str) -> str:
    return s[:1].upper() + s[1:]


def where(label: str, p: dict[str, Any]) -> str | None:
    for k in ("module", "table", "copybook", "program"):
        if p.get(k):
            return str(p[k])
    return str(p["domain"]) if label in ("Module", "Copybook", "Table") and p.get("domain") \
        else None


def build_card(label: str, p: dict[str, Any], groups: list[dict[str, Any]],
               derived: dict[str, list[str]], area: str | None = None) -> ComponentCard:
    sections = [CardSection(key=g["key"], title=title(label, g["key"]), items=g["items"],
                            total=g["total"]) for g in groups]
    for key, names in derived.items():
        uniq = sorted(set(names))
        if uniq:
            sections.append(CardSection(key=key, title=title(label, key), items=uniq[:MAX_ITEMS],
                                        total=len(uniq)))
    order = ORDER.get(label, [])
    rank = {k: i for i, k in enumerate(order)}
    sections.sort(key=lambda s: (rank.get(s.key, len(order)), s.title))
    band = p.get("riskBand")
    return ComponentCard(
        id=p["uid"], label=label, name=str(p.get("name", p["uid"])),
        purpose=_capital(purpose(label, p)),
        where=where(label, p), domain=p.get("domain") or area, cluster=p.get("communityId"),
        riskScore=int(p["riskScore"]) if p.get("riskScore") is not None else None,
        riskBand=band if band in ("low", "medium", "high") else None,
        sections=sections[:MAX_SECTIONS])


async def _cards_for(label: str, uids: list[str]) -> dict[str, ComponentCard]:
    extra = DERIVED.get(label, {})
    derived = "".join(f", {expr} AS `{key}`" for key, expr in extra.items())
    area = AREA.get(label, "null")
    rows = await run_read(
        f"UNWIND $uids AS uid MATCH (n:{label} {{uid: uid}}) {GROUPS} "
        f"RETURN n{{.*}} AS n, groups, {area} AS area{derived}", {"uids": uids, "max": MAX_ITEMS})
    return {r["n"]["uid"]: build_card(label, r["n"], r["groups"], {k: r[k] for k in extra},
                                      r["area"]) for r in rows}


@cached(ttl=300, maxsize=128)
async def cards(ids: tuple[str, ...]) -> list[ComponentCard]:
    """Cards in the order asked; ids that no longer exist are skipped."""
    by_label: dict[str, list[str]] = defaultdict(list)
    for node_id in dict.fromkeys(ids):
        label, uid = parse_id(node_id)
        by_label[label].append(uid)
    found: dict[str, ComponentCard] = {}
    for label, uids in by_label.items():
        found |= await _cards_for(label, uids)
    return [found[i] for i in dict.fromkeys(ids) if i in found]
