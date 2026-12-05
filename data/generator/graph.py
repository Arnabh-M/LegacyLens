"""In-memory graph builder that writes deterministic CSV files.

Conventions
-----------
* Every node has a unique ``uid`` of the form ``"<Label>:<key>"`` plus a display ``name``.
* Every relationship has ``confidence`` (certain | inferred | unresolved) and ``evidence``.
* Output: ``nodes_<Label>.csv`` and ``rels_<TYPE>.csv``; list values are joined with ``|``.
"""

from __future__ import annotations

import csv
from pathlib import Path
from typing import Any

CONFIDENCE = ("certain", "inferred", "unresolved")
LIST_SEP = "|"


def uid(label: str, key: str) -> str:
    return f"{label}:{key}"


class Graph:
    def __init__(self) -> None:
        self.nodes: dict[str, dict[str, dict[str, Any]]] = {}
        self.rels: dict[str, list[dict[str, Any]]] = {}
        self._rel_keys: set[tuple[str, str, str]] = set()

    # -- nodes -----------------------------------------------------------------
    def add_node(self, label: str, key: str, name: str, **props: Any) -> str:
        node_uid = uid(label, key)
        bucket = self.nodes.setdefault(label, {})
        if node_uid in bucket:
            raise ValueError(f"duplicate node {node_uid}")
        bucket[node_uid] = {"uid": node_uid, "name": name, **props}
        return node_uid

    def has_node(self, node_uid: str) -> bool:
        label = node_uid.split(":", 1)[0]
        return node_uid in self.nodes.get(label, {})

    def node(self, node_uid: str) -> dict[str, Any]:
        return self.nodes[node_uid.split(":", 1)[0]][node_uid]

    # -- relationships -----------------------------------------------------------
    def has_rel(self, rel_type: str, src: str, dst: str) -> bool:
        return (rel_type, src, dst) in self._rel_keys

    def add_rel(self, rel_type: str, src: str, dst: str, *, confidence: str = "certain",
                evidence: str, reason: str = "", **props: Any) -> bool:
        """Add a relationship; returns False (and adds nothing) if it already exists."""
        if confidence not in CONFIDENCE:
            raise ValueError(f"bad confidence {confidence!r}")
        if not evidence:
            raise ValueError(f"{rel_type} {src}->{dst} has no evidence")
        for end in (src, dst):
            if not self.has_node(end):
                raise ValueError(f"{rel_type}: unknown node {end}")
        key = (rel_type, src, dst)
        if key in self._rel_keys:
            return False
        self._rel_keys.add(key)
        self.rels.setdefault(rel_type, []).append({
            "from_uid": src, "to_uid": dst, "confidence": confidence,
            "evidence": evidence, "reason": reason, **props,
        })
        return True

    def out(self, rel_type: str, src: str) -> list[str]:
        return [r["to_uid"] for r in self.rels.get(rel_type, []) if r["from_uid"] == src]

    # -- output --------------------------------------------------------------------
    def counts(self) -> dict[str, int]:
        c = {f"nodes:{k}": len(v) for k, v in self.nodes.items()}
        c.update({f"rels:{k}": len(v) for k, v in self.rels.items()})
        return c

    def write_csv(self, out_dir: Path) -> None:
        out_dir.mkdir(parents=True, exist_ok=True)
        for old in out_dir.glob("*.csv"):
            old.unlink()
        for label, rows in sorted(self.nodes.items()):
            _write(out_dir / f"nodes_{label}.csv", list(rows.values()), lead=["uid", "name"])
        for rel_type, rows in sorted(self.rels.items()):
            _write(out_dir / f"rels_{rel_type}.csv", rows,
                   lead=["from_uid", "to_uid", "confidence", "evidence", "reason"])


def _write(path: Path, rows: list[dict[str, Any]], lead: list[str]) -> None:
    keys = sorted({k for r in rows for k in r} - set(lead))
    header = lead + keys
    with path.open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh, lineterminator="\n")
        w.writerow(header)
        for r in rows:
            w.writerow([_cell(r.get(k, "")) for k in header])


def _cell(v: Any) -> str:
    if isinstance(v, list):
        return LIST_SEP.join(str(x) for x in v)
    return str(v)
