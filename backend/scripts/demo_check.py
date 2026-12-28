"""Is the demo ready? Walks the demo script (BUILD_PLAN §16) and times the §14 targets.

    python -m scripts.demo_check [--base URL] [--wait] [--ai] [--runs N] [--no-perf]

Run inside the backend container (`make demo` does). Works the same against local Docker or Aura:
it uses the server's own NEO4J_* settings. Exit code 0 when every step passes and every target is
met, 1 otherwise. Output is plain ASCII so it reads the same in any terminal.
"""

from __future__ import annotations

import argparse
import asyncio
import sys
import time

import httpx

from app.db import driver
from app.db import verify as db_verify
from scripts.perf import Timing, measure
from scripts.walk import Step, walk


def wait_until_warm(http: httpx.Client, limit_s: float = 120) -> None:
    """After a restart: wait for the API, Neo4j, and the startup warm-up (planned queries)."""
    t0 = time.monotonic()
    while time.monotonic() - t0 < limit_s:
        try:
            h = http.get("/api/health", timeout=3).json()
            if h["neo4j"] == "reachable" and h.get("warm"):
                print(f"Server ready and warmed up after {time.monotonic() - t0:.0f} s")
                return
        except (httpx.HTTPError, ValueError):
            pass
        time.sleep(1)
    print(f"WARNING: the server was not warm after {limit_s:.0f} s; checking anyway")


async def carddemo_contract_checks() -> tuple[bool, list[str]]:
    """Verify CardDemo Unknown metadata and sensitive Field/Column flags in Neo4j."""
    await driver.connect_from_settings()
    issues: list[str] = []
    try:
        unknowns = await driver.run_read(
            "MATCH (u:Unknown) RETURN u.uid AS uid, u.hint AS hint, u.kind AS kind, "
            "u.reason AS reason, u.candidates AS candidates"
        )
        if not unknowns:
            issues.append("no Unknown nodes found")
        for u in unknowns:
            if not (u.get("hint") and u.get("kind") and u.get("reason")):
                issues.append(f"Unknown {u.get('uid')} missing hint/kind/reason")
            if not isinstance(u.get("candidates"), list):
                issues.append(f"Unknown {u.get('uid')} candidates is not a list")
        sf = (await driver.run_read(
            "MATCH (f:Field {sensitive: true}) RETURN count(f) AS n"
        ))[0]["n"]
        sc = (await driver.run_read(
            "MATCH (c:Column {sensitive: true}) RETURN count(c) AS n"
        ))[0]["n"]
        if sf <= 0:
            issues.append("no sensitive Field nodes found")
        if sc <= 0:
            issues.append("no sensitive Column nodes found")
    finally:
        await driver.close()
    return (not issues), issues


def report_steps(steps: list[Step], title: str = "Demo script (BUILD_PLAN 16)") -> bool:
    print(f"\n{title}")
    for s in steps:
        print(f"  {s.status:4}  {s.name:32} {s.ms:7.0f} ms  {s.detail}")
    return all(s.status != "FAIL" for s in steps)


def report_perf(timings: list[Timing]) -> bool:
    print("\nPerformance (BUILD_PLAN 14), uncached, median and worst of each")
    for t in timings:
        mark = "PASS" if t.ok else "FAIL"
        print(f"  {mark}  {t.name:38} {t.median:6.0f} ms  (worst {t.worst:5.0f})"
              f"  target < {t.target_ms:.0f} ms")
    return all(t.ok for t in timings)


async def leftover_verifications() -> int:
    """Calls an expert verified during a rehearsal (D-078). The demo needs them unresolved."""
    await driver.connect_from_settings()
    try:
        return await db_verify.count_verified()
    finally:
        await driver.close()


async def perf(runs: int) -> list[Timing]:
    await driver.connect_from_settings()
    try:
        return await measure(runs)
    finally:
        await driver.close()


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--base", default="http://localhost:8000", help="the LegacyLens API")
    ap.add_argument("--wait", action="store_true", help="wait for the server's warm-up first")
    ap.add_argument("--ai", action="store_true", help="also call the LLM for the explanation")
    ap.add_argument("--runs", type=int, default=5, help="timed runs per performance target")
    ap.add_argument("--no-perf", action="store_true", help="skip the performance timings")
    args = ap.parse_args()

    left = asyncio.run(leftover_verifications())
    print(f"\n  {'FAIL' if left else 'PASS'}  Expert verifications reset "
          f"{'':12} {left} verified call(s) in the graph"
          + (": run `make unverify` / `./tasks.ps1 unverify` (or `make demo`)" if left else ""))
    dataset = "synthetic"
    with httpx.Client(base_url=args.base, timeout=30) as http:
        if args.wait:
            wait_until_warm(http)
        try:
            raw_ds = http.get("/api/health", timeout=5).json().get("dataset")
            dataset = (raw_ds or "synthetic").lower()
        except (httpx.HTTPError, ValueError):
            dataset = "synthetic"
        print(f"  Dataset: {dataset}")
        t0 = time.perf_counter()
        title = ("CardDemo contract checks" if dataset == "carddemo"
                 else "Demo script (BUILD_PLAN 16)")
        steps_ok = report_steps(walk(http, ai=args.ai, dataset=dataset), title=title)
        print(f"  The API side of the check took {time.perf_counter() - t0:.1f} s")

    contract_ok = True
    if dataset == "carddemo":
        contract_ok, issues = asyncio.run(carddemo_contract_checks())
        print(f"  {'PASS' if contract_ok else 'FAIL'}  CardDemo Unknown & sensitive flags"
              + ("" if contract_ok else f": {'; '.join(issues)}"))
        perf_ok = True
    else:
        perf_ok = True if args.no_perf else report_perf(asyncio.run(perf(args.runs)))

    ok = steps_ok and contract_ok and perf_ok and not left
    print("\nDEMO READY" if ok else "\nNOT READY: see FAIL above")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
