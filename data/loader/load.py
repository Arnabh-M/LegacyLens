"""Batched UNWIND loader + Cypher-file runner.

Labels and relationship types are checked against a fixed allow-list before they are put
into Cypher text (they cannot be query parameters); all values travel as parameters.
"""

from __future__ import annotations

import csv
import logging
import os
import re
from pathlib import Path
from typing import Any

from neo4j import Driver, GraphDatabase

log = logging.getLogger("seed")

LABELS = {"System", "Domain", "Module", "Program", "Paragraph", "Copybook", "Field", "Table",
          "Column", "BusinessRule", "Job", "Transaction", "Unknown"}
REL_TYPES = {"HAS_DOMAIN", "HAS_MODULE", "CONTAINS", "CALLS", "INCLUDES", "DEFINES", "READS",
             "WRITES", "HAS_COLUMN", "MAPS_TO", "USES_FIELD", "IMPLEMENTED_IN", "GOVERNS", "RUNS",
             "INVOKES"}
INT_PROPS = {"loc", "startLine", "endLine", "length"}
LIST_PROPS = {"candidates"}
BOOL_PROPS = {"sensitive"}  # "true"/"True" -> true; empty -> absent (D-077)
BATCH = 1000


def driver_from_env() -> tuple[Driver, str]:
    uri = os.environ.get("NEO4J_URI", "bolt://localhost:7687")
    auth = (os.environ.get("NEO4J_USER", "neo4j"), os.environ.get("NEO4J_PASSWORD", "legacylens"))
    # Re-running 01_constraints is expected; hide its INFORMATION-level "already exists" notices.
    drv = GraphDatabase.driver(uri, auth=auth, notifications_min_severity="WARNING")
    drv.verify_connectivity()
    return drv, os.environ.get("NEO4J_DATABASE", "neo4j")


def _convert(row: dict[str, str]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for k, v in row.items():
        if k in LIST_PROPS:
            out[k] = [x for x in v.split("|") if x]
        elif v == "":
            continue  # absent property, not an empty string
        elif k in INT_PROPS:
            out[k] = int(v)
        elif k in BOOL_PROPS:
            out[k] = v.strip().lower() == "true"
        else:
            out[k] = v
    return out


def _read(path: Path) -> list[dict[str, Any]]:
    with path.open(encoding="utf-8", newline="") as fh:
        return [_convert(r) for r in csv.DictReader(fh)]


def _batches(rows: list[Any]):
    for i in range(0, len(rows), BATCH):
        yield rows[i:i + BATCH]


def wipe(drv: Driver, db: str) -> None:
    with drv.session(database=db) as s:
        s.run("MATCH (n) CALL (n) { DETACH DELETE n } IN TRANSACTIONS OF 2000 ROWS").consume()


def load_csvs(drv: Driver, db: str, seed_dir: Path) -> dict[str, int]:
    counts: dict[str, int] = {}
    with drv.session(database=db) as s:
        for path in sorted(seed_dir.glob("nodes_*.csv")):
            label = path.stem.removeprefix("nodes_")
            if label not in LABELS:
                raise ValueError(f"unexpected label {label}")
            rows = _read(path)
            for b in _batches(rows):
                s.run(f"UNWIND $rows AS row CREATE (n:{label}) SET n = row", rows=b).consume()
            counts[label] = len(rows)

        for path in sorted(seed_dir.glob("rels_*.csv")):
            rel_type = path.stem.removeprefix("rels_")
            if rel_type not in REL_TYPES:
                raise ValueError(f"unexpected relationship type {rel_type}")
            groups: dict[tuple[str, str], list[dict[str, Any]]] = {}
            for r in _read(path):
                src, dst = r.pop("from_uid"), r.pop("to_uid")
                key = (src.split(":", 1)[0], dst.split(":", 1)[0])
                if not set(key) <= LABELS:
                    raise ValueError(f"unexpected endpoint labels {key}")
                groups.setdefault(key, []).append({"from_uid": src, "to_uid": dst, "props": r})
            total = 0
            for (fl, tl), rows in sorted(groups.items()):
                q = (f"UNWIND $rows AS row MATCH (a:{fl} {{uid: row.from_uid}}) "
                     f"MATCH (b:{tl} {{uid: row.to_uid}}) "
                     f"CREATE (a)-[r:{rel_type}]->(b) SET r = row.props")
                for b in _batches(rows):
                    s.run(q, rows=b).consume()
                total += len(rows)
            counts[rel_type] = total
    return counts


def split_statements(text: str) -> list[str]:
    """Split a .cypher file on ';' at line ends, dropping // comment lines."""
    lines = [ln for ln in text.splitlines() if not ln.strip().startswith("//")]
    parts = re.split(r";\s*$", "\n".join(lines), flags=re.MULTILINE)
    return [p.strip() for p in parts if p.strip()]


def run_file(drv: Driver, db: str, path: Path) -> list[list[dict[str, Any]]]:
    results = []
    with drv.session(database=db) as s:
        for stmt in split_statements(path.read_text(encoding="utf-8")):
            results.append([r.data() for r in s.run(stmt)])
    return results
