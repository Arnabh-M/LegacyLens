"""Offline analysis and targeted JSON inspection. Run from data/."""

import argparse
import json
from pathlib import Path

from . import analyze, summary
from .engine import evaluate
from .lineage import Lineage


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("path")
    cli.add_argument("--root", help="Root for copybooks and relative evidence paths")
    cli.add_argument("--format", choices=("auto", "fixed", "free"), default="auto")
    cli.add_argument("--revision", help="Known source revision for evidence references")
    cli.add_argument("--summary", action="store_true", help="Phase 1 counts only")
    cli.add_argument(
        "--show", choices=["ir", "symbols", "flows", "calls", "findings", "boundaries", "chains"]
    )
    cli.add_argument("--program", type=str.upper)
    cli.add_argument("--name", type=str.upper, help="Exact symbol name for --show symbols")
    cli.add_argument("--trace", metavar="SYMBOL_ID")
    cli.add_argument("--direction", choices=["up", "down"], default="down")
    cli.add_argument("--depth", type=int, default=3)
    cli.add_argument("--limit", type=int, default=10)
    cli.add_argument("--export", type=Path, help="Save complete Phase 2 JSON to a new file")
    args = cli.parse_args()
    if min(args.depth, args.limit) < 1:
        cli.error("depth and limit must be positive")
    result = analyze(args.path, root=args.root, source_format=args.format, revision=args.revision)
    if args.summary or args.show == "ir":
        if args.export or args.trace:
            cli.error("--summary and --show ir are Phase 1 only")
        output = summary(result) if args.summary else result
    else:
        r = evaluate(result)
        g = Lineage(r)
        if args.export:
            with args.export.open("x", encoding="utf-8") as stream:
                json.dump(r, stream, default=vars, sort_keys=True, separators=(",", ":"))
        if args.trace:
            if args.trace not in r.symbols:
                cli.error("Unknown ID. Look up the scoped ID with --show symbols --name NAME.")
            output = g.trace(args.trace, args.direction, args.depth, args.limit)
        elif args.show:
            if args.show == "symbols":
                rows = (x for x in r.symbols.values() if not args.name or x.name == args.name)
            elif args.show == "chains":
                rows = g.two_steps()
            else:
                rows = getattr(r, args.show)
            output = []
            for row in rows:
                item = row[0] if isinstance(row, tuple) else row
                if not args.program or getattr(item, "site", item).program == args.program:
                    if args.show == "calls":
                        origins = {
                            key: r.definitions[key].site
                            for candidate in row.reaching.candidates
                            for key in candidate.origins
                        }
                        output.append({**vars(row), "assignments": origins})
                    else:
                        output.append(row)
                    if len(output) == args.limit:
                        break
        else:
            output = {"source": summary(result), "flow": g.summary()}
    print(json.dumps(output, default=vars, indent=2, sort_keys=True))


if __name__ == "__main__":
    main()
