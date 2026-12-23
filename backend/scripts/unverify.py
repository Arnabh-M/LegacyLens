"""Undo every expert verification (D-078): each verified call goes back to the unresolved call
it was, with its `?` node. Seconds, unlike a full reseed. Run between demo rehearsals:

    python -m scripts.unverify        (make unverify / ./tasks.ps1 unverify)

The running server's cached answers are not this process's: restart the backend afterwards, or
use `make demo`, which reseeds and restarts.
"""

from __future__ import annotations

import asyncio
import sys

from app.db import driver
from app.db import verify as db_verify


async def main() -> int:
    await driver.connect_from_settings()
    try:
        n = await db_verify.unverify_all()
    finally:
        await driver.close()
    print(f"Restored {n} verified call(s) to unresolved." if n else "Nothing to undo.")
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
