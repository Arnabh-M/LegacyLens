"""Fast, database-free checks of the generated dataset (run: cd data && pytest -q tests)."""

from __future__ import annotations

import hashlib
from collections import Counter
from pathlib import Path

import pytest

from generator.context import Ctx
from generator.generate import build, generate
from loader.load import _convert

FIELD, COPYBOOK = "Field:CUST-ACCT-NO", "Copybook:CUSTREC"


@pytest.fixture(scope="module")
def ctx() -> Ctx:
    return build(42)


def rels(ctx: Ctx, rel_type: str) -> list[dict]:
    return ctx.g.rels.get(rel_type, [])


def prog_of(para_uid: str) -> str:
    return "Program:" + para_uid.split(":", 1)[1].split(".")[0]


def story(ctx: Ctx) -> dict:
    includers = {r["from_uid"] for r in rels(ctx, "INCLUDES") if r["to_uid"] == COPYBOOK}
    field_paras = {r["from_uid"] for r in rels(ctx, "USES_FIELD") if r["to_uid"] == FIELD}
    users = {prog_of(p) for p in field_paras}
    columns = [r["to_uid"] for r in rels(ctx, "MAPS_TO") if r["from_uid"] == FIELD]
    tables = {"Table:" + c.split(":", 1)[1].split(".")[0] for c in columns}
    touchers = {r["from_uid"] for t in ("READS", "WRITES") for r in rels(ctx, t)
                if r["to_uid"] in tables}
    affected = includers | touchers
    rules = ({r["from_uid"] for r in rels(ctx, "GOVERNS") if r["to_uid"] in tables | {FIELD}}
             | {r["from_uid"] for r in rels(ctx, "IMPLEMENTED_IN") if r["to_uid"] in field_paras})
    jobs = {r["from_uid"] for r in rels(ctx, "RUNS") if r["to_uid"] in affected}
    unresolved = [r for r in rels(ctx, "CALLS")
                  if r["from_uid"] in affected and r["confidence"] == "unresolved"]
    return dict(includers=includers, users=users, columns=columns, tables=tables,
                affected=affected, rules=rules, jobs=jobs, unresolved=unresolved)


def test_demo_story_is_exact(ctx: Ctx) -> None:
    s = story(ctx)
    assert ctx.g.node(FIELD)["pic"] == "PIC 9(10)"
    assert len(s["includers"]) == 30
    assert len(s["users"]) == 25 and s["users"] <= s["includers"]
    assert s["tables"] == {"Table:CUST_MASTER", "Table:ACCT_BAL", "Table:TXN_HIST"}
    assert len(s["columns"]) == 3
    assert s["affected"] == s["includers"]  # nobody else touches the story's tables
    assert len(s["rules"]) == 6
    assert s["jobs"] == {"Job:NIGHTLY-POST", "Job:EOM-STMT", "Job:DAILY-RECON",
                         "Job:WEEKLY-CUST-SYNC"}
    assert len(s["unresolved"]) == 2


def test_story_has_inferred_edges_and_acctupd_hub(ctx: Ctx) -> None:
    s = story(ctx)
    inferred = [r for t in ("READS", "USES_FIELD", "CALLS") for r in rels(ctx, t)
                if r["confidence"] == "inferred"
                and (r["from_uid"] in s["affected"] or prog_of(r["from_uid"]) in s["affected"])]
    assert len(inferred) >= 3
    fan_in = Counter(r["to_uid"] for r in rels(ctx, "CALLS"))
    assert fan_in.most_common(1)[0][0] == "Program:ACCTUPD"
    assert len(ctx.g.node("Program:ACCTUPD")["summary"]) > 150


def test_path_lncalc01_to_cust_master(ctx: Ctx) -> None:
    edges = {(r["from_uid"], r["to_uid"]) for t in ("CALLS", "READS") for r in rels(ctx, t)}
    assert ("Program:LNCALC01", "Program:LNACCT01") in edges
    assert ("Program:LNACCT01", "Program:ACCTINQ") in edges
    assert ("Program:ACCTINQ", "Table:CUST_MASTER") in edges


def test_size_and_mix(ctx: Ctx) -> None:
    counts = ctx.g.counts()
    nodes = sum(v for k, v in counts.items() if k.startswith("nodes:"))
    assert 3000 <= nodes <= 4000
    assert 200 <= counts["nodes:Program"] <= 500
    assert 6 <= counts["nodes:Domain"] <= 8
    conf = Counter(r["confidence"] for r in rels(ctx, "CALLS"))
    total = sum(conf.values())
    assert 0.03 <= conf["inferred"] / total <= 0.08
    assert 0.015 <= conf["unresolved"] / total <= 0.035


def test_few_orphans_and_unused_fields(ctx: Ctx) -> None:
    reached = {r["to_uid"] for t in ("CALLS", "RUNS", "INVOKES") for r in rels(ctx, t)}
    orphans = set(ctx.g.nodes["Program"]) - reached
    assert 3 <= len(orphans) <= 10
    used = {r["to_uid"] for r in rels(ctx, "USES_FIELD")}
    assert len(set(ctx.g.nodes["Field"]) - used) > 0


def test_every_relationship_has_confidence_and_evidence(ctx: Ctx) -> None:
    for rel_type, rows in ctx.g.rels.items():
        for r in rows:
            assert r["confidence"] in ("certain", "inferred", "unresolved"), rel_type
            assert r["evidence"], rel_type
    unresolved_targets = {r["to_uid"].split(":")[0] for r in rels(ctx, "CALLS")
                          if r["confidence"] == "unresolved"}
    assert unresolved_targets == {"Unknown"}


def test_call_graph_is_layered_and_acyclic(ctx: Ctx) -> None:
    """Program CALLs always go 'down' the call order, so depth is meaningful (risk factor)."""
    order = {p.uid: p.order for p in ctx.progs.values()}
    calls = [r for r in rels(ctx, "CALLS") if r["to_uid"] in order]
    assert all(order[r["from_uid"]] < order[r["to_uid"]] for r in calls)
    assert {p.tier for p in ctx.progs.values()} == set(range(6))


def test_sensitive_fields_and_their_columns(ctx: Ctx) -> None:
    """D-077: identity and money fields are sensitive, and so is every column they map to.
    Anything else leaves the property out (absent = not sensitive)."""
    fields, columns = ctx.g.nodes["Field"], ctx.g.nodes["Column"]
    assert fields[FIELD].get("sensitive") is True
    assert "sensitive" not in fields["Field:SQLCODE"]
    flagged = {u for u, f in fields.items() if f.get("sensitive")}
    assert 0 < len(flagged) < len(fields) / 2
    for r in rels(ctx, "MAPS_TO"):
        assert columns[r["to_uid"]].get("sensitive", False) == (r["from_uid"] in flagged)
    assert _convert({"uid": "x", "sensitive": "True"})["sensitive"] is True
    assert "sensitive" not in _convert({"uid": "x", "sensitive": ""})


def test_deterministic(tmp_path: Path) -> None:
    def digest(d: Path) -> str:
        h = hashlib.sha256()
        for f in sorted(d.glob("*.csv")):
            h.update(f.name.encode() + f.read_bytes())
        return h.hexdigest()

    generate(42, tmp_path / "a")
    generate(42, tmp_path / "b")
    assert digest(tmp_path / "a") == digest(tmp_path / "b")
