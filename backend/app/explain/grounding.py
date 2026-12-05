"""Grounding check (BUILD_PLAN 12, D-053): keep only sentences backed by the data given.

A sentence is kept when
  * it cites at least one id that was in the input (n3, e7); unknown ids are removed, and
  * every identifier-looking word in it (ACCTVAL, CUST-ACCT-NO, BR-004) occurs in the data:
    an LLM that invents a program name loses that sentence.
Everything is plain text here; the UI renders it as text (never as HTML).
"""

from __future__ import annotations

import re
from typing import Any

from app.explain.context import IDENT, Context
from app.models.explain import Sentence

# Upper-case words an explanation may use that aren't names in the graph.
COMMON = {"COBOL", "CICS", "DB2", "JCL", "PIC", "COMP", "COMP-3", "SQL", "VSAM", "IBM", "API",
          "ID", "IDS", "CRUD", "ETL", "I/O", "IO", "IT", "OK", "NOT", "AND", "OR", "THE", "A",
          "AI", "UI", "DCLGEN", "MVS", "ZOS", "Z/OS", "ISPF", "EOD", "EOM", "SLA", "BAU",
          "CSV", "PDF", "USD", "EUR", "GBP", "INR"}
MAX_SENTENCES = 6
MAX_RISKS = 4
# Models like typographic hyphens (ACCOUNTS‑CORE with U+2011); names use the ASCII one.
HYPHENS = str.maketrans({"‐": "-", "‑": "-", "‒": "-", "−": "-"})


def _ids(raw: Any) -> list[str]:
    if isinstance(raw, str):
        raw = re.findall(r"[ne]\d+", raw)
    if not isinstance(raw, list):
        return []
    return [str(x).strip() for x in raw][:8]


NUMBER = re.compile(r"(?<![\w.])\d+(?:\.\d+)?(?![\w.]*[A-Za-z])")


def known_numbers(ctx: Context, question: str = "") -> set[str]:
    """Numbers a sentence may use: those in the data or the question, the item counts, and 100
    (scores are out of 100)."""
    return (set(NUMBER.findall(ctx.prompt_block())) | set(NUMBER.findall(question))
            | {str(len(ctx.nodes)), str(len(ctx.edges)), "100"})


def ground_sentences(items: Any, ctx: Context, known: set[str],
                     limit: int, numbers: set[str] | None = None) -> tuple[list[Sentence], int]:
    """(kept sentences, how many were dropped)."""
    kept: list[Sentence] = []
    dropped = 0
    for item in items if isinstance(items, list) else []:
        if not isinstance(item, dict):
            dropped += 1
            continue
        text = str(item.get("text", "")).translate(HYPHENS).strip()[:400]
        refs = [ctx.refs[i] for i in dict.fromkeys(_ids(item.get("evidence")))
                if i in ctx.refs]
        invented = [w for w in IDENT.findall(text) if w not in known and w not in COMMON
                    and len(w) >= 3]
        # A number the data doesn't contain ("called by 99 programs") was made up.
        guessed = [x for x in NUMBER.findall(text) if numbers is not None and x not in numbers]
        if not text or not refs or invented or guessed:
            dropped += 1
            continue
        if len(kept) < limit:
            kept.append(Sentence(text=text, evidence=refs))
    return kept, dropped


def ground_follow_ups(items: Any, known: set[str]) -> list[str]:
    out: list[str] = []
    for q in items if isinstance(items, list) else []:
        q = str(q).translate(HYPHENS).strip()[:160]
        if not q or any(w not in known and w not in COMMON and len(w) >= 3
                        for w in IDENT.findall(q)):
            continue
        out.append(q if q.endswith("?") or q.endswith(".") else q + "?")
    return out[:3]


def ground(raw: dict[str, Any], ctx: Context, question: str = "") -> tuple[
        list[Sentence], list[Sentence], list[str], int]:
    known = ctx.known_names()
    nums = known_numbers(ctx, question)
    summary, d1 = ground_sentences(raw.get("summary"), ctx, known, MAX_SENTENCES, nums)
    risks, d2 = ground_sentences(raw.get("risks"), ctx, known, MAX_RISKS, nums)
    return summary, risks, ground_follow_ups(raw.get("followUps"), known), d1 + d2
