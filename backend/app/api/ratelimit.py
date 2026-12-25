"""Sliding-window rate limit for POST /api/ask (D-082).

/ask is the one endpoint that may call the LLM, whose free tier is small (8k tokens/min). On a
hosted copy, one visitor (or a bot) must not be able to use it all up. Two limits, both per
minute: one per client address and one for everybody together. 0 turns a limit off, which is the
default, so local development and the tests are not limited.

In-memory and per process: the production image runs one uvicorn worker (D-083), so the counts
are exact there.
"""

from __future__ import annotations

import time
from collections import deque
from collections.abc import Callable

from fastapi import HTTPException, Request

from app.config import get_settings

WINDOW_S = 60.0
_ALL = "*"  # the key of the shared, everybody-together window


class SlidingWindow:
    """Counts calls per key over the last `window_s` seconds. Pure apart from the clock, which
    tests replace."""

    def __init__(self, window_s: float = WINDOW_S,
                 clock: Callable[[], float] = time.monotonic) -> None:
        self.window_s = window_s
        self.clock = clock
        self._hits: dict[str, deque[float]] = {}

    def _recent(self, key: str, now: float) -> deque[float]:
        hits = self._hits.setdefault(key, deque())
        while hits and hits[0] <= now - self.window_s:
            hits.popleft()
        return hits

    def check(self, key: str, per_client: int, overall: int) -> float | None:
        """Record one call for `key` if both limits allow it and return None. Otherwise record
        nothing and return how many seconds until a slot frees up."""
        now = self.clock()
        if len(self._hits) > 10_000:  # many one-off addresses: forget the idle ones
            self._sweep(now)
        waits = []
        for k, limit in ((key, per_client), (_ALL, overall)):
            if limit <= 0:
                continue
            hits = self._recent(k, now)
            if len(hits) >= limit:
                waits.append(hits[0] + self.window_s - now)
        if waits:
            return max(1.0, max(waits))
        for k, limit in ((key, per_client), (_ALL, overall)):
            if limit > 0:
                self._hits[k].append(now)
        return None

    def _sweep(self, now: float) -> None:
        for k in list(self._hits):
            if not self._recent(k, now):
                del self._hits[k]

    def reset(self) -> None:
        self._hits.clear()


limiter = SlidingWindow()
explain_limiter = SlidingWindow()


def _enforce(window: SlidingWindow, request: Request) -> None:
    """Enforce per-client and global sliding-window limits; raise 429 with Retry-After."""
    s = get_settings()
    if s.ask_rate_per_min <= 0 and s.ask_rate_global_per_min <= 0:
        return
    # Behind the production proxy, uvicorn's --proxy-headers puts the visitor's address here.
    client = request.client.host if request.client else "unknown"
    wait = window.check(client, s.ask_rate_per_min, s.ask_rate_global_per_min)
    if wait is not None:
        seconds = int(wait + 0.999)
        raise HTTPException(
            429, f"Too many requests in a minute. Try again in {seconds} s.",
            headers={"Retry-After": str(seconds)})


async def limit_ask(request: Request) -> None:
    """FastAPI dependency for POST /api/ask: 429 with Retry-After when over a limit."""
    _enforce(limiter, request)


async def limit_explain(request: Request) -> None:
    """FastAPI dependency for POST /api/explain: 429 with Retry-After when over a limit."""
    _enforce(explain_limiter, request)
