"""Shared helpers: id parsing, allow-lists and Neo4j-row -> API-model conversion.

Labels and relationship types can't be Cypher parameters, so any value that ends up in query
text must come from the allow-lists below (never straight from the request).
"""

from __future__ import annotations

import re
from typing import Any

from app.models.graph import GraphEdge, GraphNode

LABELS = frozenset({"System", "Domain", "Module", "Program", "Paragraph", "Copybook", "Field",
                    "Table", "Column", "BusinessRule", "Job", "Transaction", "Unknown"})
REL_TYPES = frozenset({"HAS_DOMAIN", "HAS_MODULE", "CONTAINS", "CALLS", "INCLUDES", "DEFINES",
                       "READS", "WRITES", "HAS_COLUMN", "MAPS_TO", "USES_FIELD", "IMPLEMENTED_IN",
                       "GOVERNS", "RUNS", "INVOKES", "DEPENDS_ON"})

_ID = re.compile(r"^([A-Za-z]+):([A-Za-z0-9_.\-]{1,120})$")

# Node projections: `labels` is the first label, props come back as a plain map.
NODE = "n{.*, _label: labels(n)[0]}"


class BadId(ValueError):
    pass


class NotFound(LookupError):
    pass


def parse_id(node_id: str) -> tuple[str, str]:
    """'Program:ACCTUPD' -> ('Program', 'Program:ACCTUPD'); rejects anything unexpected."""
    m = _ID.match(node_id)
    if not m or m.group(1) not in LABELS:
        raise BadId(f"Invalid node id: {node_id!r}")
    return m.group(1), node_id


def check_rel_types(types: list[str] | None) -> list[str]:
    out = [t.strip().upper() for t in (types or []) if t.strip()]
    bad = [t for t in out if t not in REL_TYPES]
    if bad:
        raise BadId(f"Unknown relationship type(s): {', '.join(bad)}")
    return out


def to_node(row: dict[str, Any], **extra: Any) -> GraphNode:
    props = dict(row)
    label = props.pop("_label")
    uid = props.pop("uid")
    return GraphNode(id=uid, label=label, name=str(props.get("name", uid)), props=props, **extra)


def to_edge(row: dict[str, Any]) -> GraphEdge:
    props = dict(row["props"])
    return GraphEdge(
        id=row["id"], type=row["type"], source=row["source"], target=row["target"],
        confidence=props.pop("confidence", "certain"), evidence=props.pop("evidence", ""),
        props=props)


def context_for(label: str, p: dict[str, Any]) -> str:
    """Short 'what is this' line for search results, e.g. 'Field in copybook CUSTREC'."""
    match label:
        case "Field":
            return f"Field in copybook {p.get('copybook', '?')}"
        case "Column":
            return f"Column of table {p.get('table', '?')}"
        case "Program":
            return f"{str(p.get('type', 'program')).capitalize()} program in module " \
                   f"{p.get('module', '?')}"
        case "Paragraph":
            return f"Paragraph of program {p.get('program', '?')}"
        case "Module":
            return f"Module in domain {p.get('domain', '?')}"
        case "Copybook":
            return f"Copybook in domain {p.get('domain', '?')}"
        case "Table":
            schema = str(p.get("schema", "")).strip()
            upper = schema.upper()
            if upper == "VSAM":
                return "VSAM dataset"
            if upper == "FILE":
                return "Sequential file"
            return f"Table in schema {schema}" if schema else "Data store"
        case "BusinessRule":
            text = str(p.get("text", ""))
            return f"Business rule: {text[:80]}{'…' if len(text) > 80 else ''}"
        case "Job":
            return f"Batch job, {p.get('schedule', 'scheduled')}"
        case "Transaction":
            return str(p.get("description", "Online transaction"))
        case "Domain":
            return "Business domain"
        case _:
            return label
