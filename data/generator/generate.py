"""Generate the synthetic bank graph as CSVs.

    python -m generator.generate --seed 42 --out seed

The same seed always produces byte-identical files.
"""

from __future__ import annotations

import argparse
import random
from pathlib import Path

from generator import demo_story, relations, skeleton
from generator.context import Ctx
from generator.graph import Graph

DEFAULT_OUT = Path(__file__).resolve().parents[1] / "seed"


def build(seed: int = 42) -> Ctx:
    ctx = Ctx(rng=random.Random(seed))
    # 1. structure
    skeleton.build_hierarchy(ctx)
    skeleton.build_copybooks(ctx)
    skeleton.build_tables(ctx)
    # 2. decide the demo story's members before any random edge is drawn
    demo_story.select(ctx)
    relations.pick_orphans(ctx)
    # 3. edges: story structure first, background next, then the rest of the story
    demo_story.plant_structure(ctx)
    relations.includes(ctx)
    relations.table_access(ctx)
    relations.field_usage(ctx)
    relations.calls(ctx)
    demo_story.plant_story(ctx)
    demo_story.plant_rules(ctx)
    relations.rules(ctx, first_id=7)
    demo_story.plant_jobs(ctx)
    relations.jobs_and_transactions(ctx)
    relations.ensure_entry_points(ctx)
    return ctx


def generate(seed: int = 42, out: Path = DEFAULT_OUT) -> Graph:
    ctx = build(seed)
    ctx.g.write_csv(out)
    return ctx.g


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT)
    args = ap.parse_args()
    g = generate(args.seed, args.out)
    counts = g.counts()
    nodes = sum(v for k, v in counts.items() if k.startswith("nodes:"))
    rels = sum(v for k, v in counts.items() if k.startswith("rels:"))
    print(f"Generated {nodes} nodes, {rels} relationships -> {args.out}")
    for k in sorted(counts):
        print(f"  {k:28s} {counts[k]}")


if __name__ == "__main__":
    main()
