"""The demo script (BUILD_PLAN §16) walked through the HTTP API, step by step.

Every step calls what the browser calls at that moment and asserts what the presenter will say
(the demo-story numbers live in BUILD_PLAN §8). `walk` takes any httpx client: the real server
(`demo_check`), or FastAPI's in-process TestClient (`tests/test_demo_check.py`).
"""

from __future__ import annotations

import json
import time
from collections import Counter
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

import httpx

QUESTION = "What is affected if CUST-ACCT-NO changes length?"
FIELD_ID = "Field:CUST-ACCT-NO"


class StepFailed(AssertionError):
    pass


def check(ok: bool, why: str) -> None:
    if not ok:
        raise StepFailed(why)


@dataclass
class Step:
    name: str
    status: str  # PASS | FAIL | SKIP
    detail: str
    ms: float


@dataclass
class Walk:
    """What the steps learn and hand on (the question's card, the impact summary, ...)."""
    http: httpx.Client
    ai: bool = False  # call the LLM for the explanation (spends free-tier tokens)
    seen: dict[str, Any] = field(default_factory=dict)

    def get(self, url: str, **params: Any) -> Any:
        r = self.http.get(url, params=params or None)
        check(r.status_code == 200, f"GET {url} -> {r.status_code}")
        return r.json()

    def post(self, url: str, body: dict) -> Any:
        r = self.http.post(url, json=body)
        check(r.status_code == 200, f"POST {url} -> {r.status_code}")
        return r.json()


def connect(w: Walk) -> str:
    d = w.post("/api/connect", {"demo": True})
    s = d["schema"]
    check(d["connected"] and s["nodeCount"] > 1000, "the demo database looks empty: run seed")
    return (f"Connected: {s['nodeCount']:,} nodes, "
            f"{len(s['relationshipTypes'])} relationship types")


def role_homes(w: Walk) -> str:
    areas = [n["id"] for n in w.get("/api/overview")["nodes"]]
    cards = w.post("/api/cards", {"ids": areas})
    check(len(cards) == len(areas), "the business role's area cards are missing")
    top = w.post("/api/ask/run", {"intent": "high_risk", "params": {"top": 1}})
    check(top["rows"][0]["id"] == "Program:ACCTUPD", "the developer home should land on ACCTUPD")
    return f"business: {len(cards)} area cards · developer: riskiest = ACCTUPD"


def overview(w: Walk) -> str:
    nodes = w.get("/api/overview")["nodes"]
    check(len(nodes) == 7 and {n["label"] for n in nodes} == {"Domain"}, "expected 7 areas")
    mods = w.get("/api/expand/Domain:ACCOUNTS", limit=80)["nodes"]
    check("Module:ACCOUNTS-CORE" in {n["id"] for n in mods}, "Accounts has no ACCOUNTS-CORE")
    progs = w.get("/api/expand/Module:ACCOUNTS-CORE", limit=80)["nodes"]
    check("Program:ACCTUPD" in {n["id"] for n in progs}, "ACCOUNTS-CORE has no ACCTUPD")
    return f"7 areas -> Accounts: {len(mods)} groups -> ACCOUNTS-CORE: {len(progs)} programs"


def ask(w: Walk) -> str:
    card = w.post("/api/ask", {"question": QUESTION, "role": "business"})
    check((card["intent"], card["source"], card["autoRun"], card["runAs"])
          == ("field_impact", "template", True, "impact"), f"routed to {card['intent']}")
    ctx = card["matchedEntities"][0]["context"]
    check(ctx == "Field in copybook CUSTREC", f"entity preview says {ctx!r}")
    check("MATCH" in card["cypher"], "the card has no Cypher to show")
    w.seen["card"] = card
    return f"vetted template '{card['title']}', entity: {ctx}, runs at once"


def blast_radius(w: Walk) -> str:
    events: list[tuple[str, dict]] = []
    t0 = time.perf_counter()
    first_hop = 0.0
    with w.http.stream("GET", "/api/impact/stream",
                       params={"nodeId": FIELD_ID, "maxDepth": 3, "limit": 140}) as r:
        check(r.status_code == 200, f"stream -> {r.status_code}")
        event = None
        for line in r.iter_lines():
            if line.startswith("event: "):
                event = line[7:]
            elif line.startswith("data: ") and event:
                events.append((event, json.loads(line[6:])))
                if event == "hop" and not first_hop:
                    first_hop = (time.perf_counter() - t0) * 1000
    names = [e for e, _ in events]
    check(names == ["hop", "hop", "hop", "unresolved", "summary", "done"], f"events {names}")
    s = next(d for e, d in events if e == "summary")
    c = s["counts"]
    got = (c["programsUsing"], c["tables"], c["rules"], c["jobs"], c["unresolved"])
    check(got == (25, 3, 6, 4, 2), f"counts {got}, expected (25, 3, 6, 4, 2)")
    conf = Counter(e["confidence"] for k, d in events if k in ("hop", "unresolved")
                   for e in d["edges"])
    check(conf["inferred"] > 0 and conf["unresolved"] == 2, f"edge styles {dict(conf)}")
    w.seen["impact"] = s
    w.seen["ids"] = [n["id"] for k, d in events if k in ("hop", "unresolved") for n in d["nodes"]]
    return (f"25 programs, 3 tables, 6 rules, 4 jobs, 2 unresolved · {conf['inferred']} "
            f"dashed links · first hop {first_hop:.0f} ms")


def lenses(w: Walk) -> str:
    ids = [FIELD_ID, *[i for i in w.seen.get("ids", []) if not i.startswith("Unknown:")]][:150]
    check(len(ids) > 40, "no impact result to show in the lenses")
    cards = w.post("/api/cards", {"ids": ids})
    check(len(cards) == len(ids), "a card is missing")
    m = w.get("/api/matrix")
    check(len(m["rows"]) > 10 and m["cells"], "the matrix is empty")
    return f"{len(cards)} cards for the result, matrix {len(m['rows'])} modules"


def explain(w: Walk) -> str:
    node = w.get("/api/node/Program:ACCTUPD")["node"]
    check(node["props"].get("riskScore") == 78, "ACCTUPD's risk should be 78")
    if w.get("/api/health")["llmEnabled"] and not w.ai:
        return "ACCTUPD risk 78 · AI explanation not called (pass --ai to include it)"
    texts = []
    for wording in ("business", "developer"):
        e = w.post("/api/explain", {"nodeIds": ["Program:ACCTUPD"], "role": "business",
                                    "wording": wording})
        check(e["summary"] and all(s["evidence"] for s in e["summary"]),
              "an explanation sentence has no evidence")
        texts.append(f"{wording} {len(e['summary'])} sentences ({e['source']})")
    return "ACCTUPD risk 78 · " + ", ".join(texts) + ", every one cites evidence"


def act(w: Walk) -> str:
    s = w.seen.get("impact")
    check(s is not None, "no impact result to export")
    tags = Counter(i["tag"] for i in s["checklist"])
    check((tags["must_change"], tags["must_test"]) == (25, 5), f"checklist {dict(tags)}")
    check(len(s["testScope"]) == 6, f"test scope has {len(s['testScope'])} items, expected 6")
    chips = s["followUps"]
    check(len(chips) >= 2, "fewer than 2 next questions")
    for q in chips:
        card = w.post("/api/ask", {"question": q, "role": "business"})
        check(card["autoRun"] and card["source"] == "template", f"chip {q!r} wouldn't run at once")
    return f"checklist 25 + 5, test scope 6, {len(chips)} next questions that run at once"


STEPS: list[tuple[str, Callable[[Walk], str]]] = [
    ("1 Connect", connect),
    ("2 Pick role (homes)", role_homes),
    ("3 Overview", overview),
    ("4 Ask", ask),
    ("5 Blast radius", blast_radius),
    ("6 Switch lenses", lenses),
    ("7 Explain", explain),
    ("8 Act (export, next questions)", act),
]


def walk(http: httpx.Client, ai: bool = False) -> list[Step]:
    w = Walk(http, ai)
    out: list[Step] = []
    for name, fn in STEPS:
        t0 = time.perf_counter()
        try:
            status, detail = "PASS", fn(w)
        except (StepFailed, httpx.HTTPError, KeyError, StopIteration, IndexError) as exc:
            status, detail = "FAIL", str(exc) or type(exc).__name__
        out.append(Step(name, status, detail, (time.perf_counter() - t0) * 1000))
    return out
