"""Small async TTL cache for read-only graph queries. Cleared whenever the connection changes."""

from __future__ import annotations

import functools
from collections.abc import Awaitable, Callable
from typing import Any

from cachetools import TTLCache

_caches: list[TTLCache] = []


def cached(ttl: float = 300, maxsize: int = 256) -> Callable:
    def deco(fn: Callable[..., Awaitable[Any]]) -> Callable[..., Awaitable[Any]]:
        cache: TTLCache = TTLCache(maxsize=maxsize, ttl=ttl)
        _caches.append(cache)

        @functools.wraps(fn)
        async def wrapper(*args: Any, **kwargs: Any) -> Any:
            key = (fn.__name__, args, tuple(sorted(kwargs.items())))
            if key in cache:
                return cache[key]
            value = await fn(*args, **kwargs)
            cache[key] = value
            return value

        return wrapper

    return deco


def clear_all() -> None:
    for c in _caches:
        c.clear()
