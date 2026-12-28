"""One-shot, idempotent seed: generate -> wipe -> constraints -> load -> GDS -> precompute.

    python seed.py [--seed 42] [--source synthetic|carddemo]

Reads NEO4J_URI / NEO4J_USER / NEO4J_PASSWORD / NEO4J_DATABASE from the environment, so the
same command seeds local Docker or Aura.
"""

from __future__ import annotations

import argparse
import logging
import sys
import time
from pathlib import Path

from neo4j.exceptions import ClientError

from fetch_carddemo import DEFAULT_DEST as CARDDEMO_DIR
from fetch_carddemo import fetch as fetch_carddemo
from generator.generate import generate
from loader import load
from parser.cobol_parser import parse_directory

HERE = Path(__file__).resolve().parent
CYPHER = HERE / "cypher"
logging.basicConfig(level=logging.INFO, format="%(message)s", stream=sys.stdout)
log = logging.getLogger("seed")


def gds_available(drv, db: str) -> bool:
    try:
        with drv.session(database=db) as s:
            version = s.run("RETURN gds.version() AS v").single()["v"]
        log.info("GDS %s available", version)
        return True
    except ClientError:
        log.info("GDS not available: falling back to module-based communities")
        return False


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--source", choices=["synthetic", "carddemo"], default="synthetic")
    args = ap.parse_args()
    t0 = time.perf_counter()

    if args.source == "carddemo":
        if not CARDDEMO_DIR.exists() or not any(CARDDEMO_DIR.iterdir()):
            try:
                fetch_carddemo(CARDDEMO_DIR)
            except Exception as exc:
                raise SystemExit(
                    f"Could not fetch CardDemo ({exc}). Run 'python fetch_carddemo.py' "
                    f"with network access or place the repo in {CARDDEMO_DIR}."
                ) from exc
        seed_dir = HERE / "seed_carddemo"
        parse_directory(CARDDEMO_DIR, seed_dir, system_name="CARDDEMO")
        log.info("1/5 parsed CardDemo COBOL/Copybook/JCL/CSD/DDL CSVs into %s", seed_dir)
    else:
        seed_dir = HERE / "seed"
        generate(args.seed, seed_dir)
        log.info("1/5 generated CSVs in %s", seed_dir)

    drv, db = load.driver_from_env()
    try:
        load.wipe(drv, db)
        load.run_file(drv, db, CYPHER / "01_constraints.cypher")
        with drv.session(database=db) as s:
            s.run("CALL db.awaitIndexes(120)").consume()
        log.info("2/5 wiped database, constraints and indexes ready")

        counts = load.load_csvs(drv, db, seed_dir)
        with drv.session(database=db) as s:
            s.run("MATCH (sys:System) SET sys.source = $source", source=args.source).consume()
        nodes = sum(v for k, v in counts.items() if k[0].isupper() and not k.isupper())
        log.info("3/5 loaded %d nodes, %d relationships", nodes, sum(counts.values()) - nodes)

        if gds_available(drv, db):
            res = load.run_file(drv, db, CYPHER / "03_gds.cypher")
            louvain = res[2][0]
            log.info("4/5 Louvain: %d communities (modularity %.3f)",
                     louvain["communityCount"], louvain["modularity"])
        else:
            load.run_file(drv, db, CYPHER / "03_gds_fallback.cypher")
            log.info("4/5 fallback: one community per module")

        load.run_file(drv, db, CYPHER / "04_precompute.cypher")
        log.info("5/5 precomputed DEPENDS_ON, fan-in/out and risk scores")
    finally:
        drv.close()
    log.info("Seed complete in %.1f s", time.perf_counter() - t0)


if __name__ == "__main__":
    main()
