"""Intent router (BUILD_PLAN 10.3 step 2): pick the template a question asks for. Rule-based.

The question is lower-cased and every linked name is replaced by <e1>, <e2>, … so a rule can
tell "which programs depend on <e1>" (who calls it) from "what does <e1> depend on" (what it
calls). Rules are tried in order; a rule lists intents to try in order, and an intent applies
only when the question names something of a type its template accepts (a Field for field_impact,
anything traceable for change_impact, …).
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

from app.impact.collect import PLAIN
from app.nl.linker import Candidate, Mention
from app.templates import TEMPLATES

E = r"<e\d>"
AUTO_RUN = 0.8  # a template question this sure (and with no ambiguity) runs at once
PLAIN_ORDER = ("Program", "Field", "Table", "Copybook", "Module", "Domain", "Column", "Paragraph")
CHANGE = (r"chang\w*|renam\w*|delet\w*|remov\w*|drop\w*|modif\w*|widen\w*|expand\w*|"
          r"increas\w*|grow\w*|shrink\w*|alter\w*|extend\w*|retir\w*|resiz\w*")


@dataclass(frozen=True)
class Rule:
    intents: tuple[str, ...]
    pattern: str
    slots: int  # entities the rule needs: 0 none, 1 or 2 required, -1 optional
    confidence: float = 0.9


RULES: tuple[Rule, ...] = (
    Rule(("path_between",),
         rf"\bhow (?:does|do|can|could|is|are|would) {E} (?:\w+ ){{0,2}}(?:reach\w*|get to|"
         rf"connect\w*|flow\w*|lead\w*|end up|touch\w*|affect\w*|relate\w*|link\w*|talk\w*)\b.*{E}"
         rf"|\b(?:path|route|connection|chain|link)s? (?:from|between) {E} (?:to|and) {E}"
         rf"|\bdoes {E} (?:reach|touch|lead to|flow to|get to) {E}|\bfrom {E} to {E}", 2, 0.95),
    Rule(("field_impact", "change_impact"),
         rf"\b(?:affected|impacted|impact|impacts|break|breaks|broken|blast radius|ripple|"
         rf"fallout|knock-on|happens?)\b.*\b(?:if|when|by)\b.*\b(?:{CHANGE})"
         rf"|\bwhat breaks\b|\bblast radius of\b|\bimpact (?:of|on) (?:changing |a change to )?{E}"
         rf"|\bif (?:i |we )?(?:{CHANGE}) {E}", 1, 0.92),
    Rule(("orphans",),
         r"\b(?:nobody|no one|no-one|never|not|un)[ -]?(?:call\w*|us\w*|read\w*|referenc\w*|"
         r"run\w*|invok\w*|reach\w*)\b|\borphan\w*|\bdead[ -]code\b|\bunreferenced\b", 0),
    Rule(("table_writers",),
         r"\bshared tables?\b|\btables? (?:that )?(?:are |get )?(?:written|updated) by "
         r"(?:more than one|several|multiple|many|two or more)\b|\bmore than one program writes?\b"
         r"|\bmultiple writers\b", 0),
    Rule(("high_risk",),
         r"\briskiest\b|\bmost risky\b|\bhighest[- ]risk\b|\bhigh[- ]risk\b|\bmost dangerous\b"
         r"|\brisk (?:ranking|ranked)\b|\btop \d+\b.*\brisk|\bwhich\b.*\brisky\b", -1),
    Rule(("rules_for_table", "rules_for_domain"),
         r"\b(?:business )?rules?\b|\bpolic(?:y|ies)\b|\bregulations?\b|\bconstraints?\b", 1),
    Rule(("jobs_running",),
         rf"\b(?:jobs?|batch|schedul\w*|transactions?)\b.*\b(?:run\w*|start\w*|trigger\w*|"
         rf"call\w*|execut\w*|invok\w*)\b|\bwhen (?:does|do|is) {E} run|\bwhat (?:runs|starts|"
         rf"triggers|schedules) {E}|\bwho (?:runs|starts|triggers) {E}", 1),
    Rule(("table_writers",),
         r"\b(?:writes?|wrote|written|writing|updat\w*|insert\w*|populat\w*|load\w*)\b", 1, 0.85),
    Rule(("depends_on",),
         rf"\b(?:does|do) {E} (?:\w+ )?(?:depend|rely|call|use|need|read|include|touch|write)\b"
         rf"|{E}(?:'s)? (?:dependencies|depends on)\b|\bdependencies (?:of|for) {E}"
         rf"|\bdownstream (?:of|from) {E}|\bwhat (?:is|are) {E} (?:depending|dependent) on", 1),
    Rule(("who_calls", "field_usage"),
         rf"\b(?:depend\w*|rel(?:y|ies|ying)|built) (?:up)?on {E}"
         rf"|\b(?:who|what|which(?: \w+){{0,2}}) (?:calls?|uses?|includes?|reads?|invokes?|"
         rf"needs?|references?) (?:the )?{E}"
         rf"|\bcallers? (?:of|for) {E}|\busers? of {E}|{E} (?:is |gets )?(?:called|used|included|"
         rf"read|referenced|invoked) by\b|\bupstream (?:of|from) {E}", 1),
    Rule(("field_usage",),
         rf"\bwhere (?:is|are) {E} (?:used|read|written|referenced)|\busage of {E}"
         rf"|\bwhere\b.*{E}.*\bused\b", 1),
    Rule(("programs_in_module",),
         rf"\b(?:programs?|what'?s|what is|what are|contents?|list|show|inside|members?)\b.*"
         rf"\b(?:in|inside|of|within) (?:the )?{E}|\bdescribe {E}", 1, 0.85),
)


@dataclass
class Route:
    intent: str
    confidence: float
    entities: dict[str, tuple[Mention, Candidate]] = field(default_factory=dict)
    extra: dict[str, Any] = field(default_factory=dict)


def shape(question: str, mentions: list[Mention]) -> str:
    """'How does LNCALC01 reach CUST_MASTER?' -> 'how does <e1> reach <e2>?'"""
    out, last = [], 0
    for i, m in enumerate(mentions, 1):
        out += [question[last:m.start].lower(), f"<e{i}>"]
        last = m.end
    out.append(question[last:].lower())
    return re.sub(r"\s+", " ", "".join(out)).strip()


def best_for(m: Mention, labels: tuple[str, ...]) -> Candidate | None:
    return next((c for c in m.candidates if c.label in labels), None)


Bound = dict[str, tuple[Mention, Candidate]]


def bind(intent: str, slots: int, mentions: list[Mention]) -> Bound | None:
    """Fill the template's entity params from the mentions, in question order."""
    t = TEMPLATES[intent]
    out: Bound = {}
    free = list(mentions)
    for p in t.entity_params():
        if slots == 0:
            break
        hit = next(((m, c) for m in free if (c := best_for(m, p.labels))), None)
        if hit:
            out[p.name] = hit
            free.remove(hit[0])
        elif p.required:
            return None
    needed = max(slots, 0)
    return out if len(out) >= needed else None


def extras(intent: str, q: str) -> dict[str, Any]:
    q = q.lower()
    x: dict[str, Any] = {}
    if intent == "field_impact":
        x["change"] = ("rename" if re.search(r"\brenam", q) else
                       "delete" if re.search(r"\b(?:delet|remov|drop|retir)", q) else
                       "type" if re.search(r"\b(?:type|format|numeric|alphanumeric|comp-3|"
                                           r"packed|signed)\b", q) else "length")
        pic = re.search(r"\b(?:to|into|as)\s+(?:pic(?:ture)?\s+)?((?:s?9|x|a)\(\d{1,3}\)"
                        r"(?:v9+|v9\(\d{1,2}\))?(?:\s+comp-3)?)", q)
        if pic:
            x["newPic"] = pic.group(1).upper()
    if intent == "change_impact":
        x["direction"] = "up" if "upstream" in q else "down" if "downstream" in q else "both"
    if intent in ("who_calls", "depends_on", "change_impact", "jobs_running"):
        hops = re.search(r"\b(\d)\s+(?:hops?|levels?|steps?)\b", q)
        if hops:
            x["depth"] = int(hops.group(1))
    if intent == "high_risk":
        top = re.search(r"\btop\s+(\d{1,2})\b|\b(\d{1,2})\s+(?:most\s+)?(?:riskiest|risky)\b", q)
        if top:
            x["top"] = int(top.group(1) or top.group(2))
    if intent == "orphans":
        x["kind"] = "fields" if re.search(r"\b(?:fields?|data items?|variables?)\b", q) and \
            not re.search(r"\bprograms?\b", q) else "programs"
    return x


def route(question: str, mentions: list[Mention]) -> tuple[Route | None, str | None]:
    """(route, None), or (None, why) when a rule fits but the names it needs are missing."""
    text = shape(question, mentions)
    missing: str | None = None
    for rule in RULES:
        if not re.search(rule.pattern, text):
            continue
        for intent in rule.intents:
            bound = bind(intent, rule.slots, mentions)
            if bound is None:
                continue
            scores = [c.score for _, c in bound.values()]
            conf = round(rule.confidence * (min(scores) if scores else 1.0), 3)
            return Route(intent, conf, bound, extras(intent, question)), None
        if missing is None:
            labels = sorted({lbl for i in rule.intents for p in TEMPLATES[i].entity_params()
                             for lbl in p.labels}, key=lambda lbl: PLAIN_ORDER.index(lbl)
                            if lbl in PLAIN_ORDER else 99)
            words = [PLAIN.get(lbl, (lbl.lower(),))[0] for lbl in labels]
            what = " or ".join(words) if len(words) <= 3 else \
                f"{', '.join(words[:3])} or similar"
            missing = (f"This sounds like “{TEMPLATES[rule.intents[0]].title.lower()}”, but I "
                       f"couldn't find the name of a {what} in it. Names are matched as written, "
                       f"e.g. CUST-ACCT-NO or ACCTUPD.")
    return None, missing
