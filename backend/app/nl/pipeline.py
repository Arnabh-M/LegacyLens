"""The Ask pipeline (BUILD_PLAN 10.3): link -> route -> fill params -> interpretation card.

Nothing here writes Cypher from the question. A question either fills a vetted template, or it
gets an honest "no template fits yet" with example questions that do work (Phase 6 adds the LLM
fallback at exactly that point). Running is a separate step (`run`), by token or by template
params, so what runs is always what the card showed.
"""

from __future__ import annotations

import uuid
from typing import Any

from cachetools import TTLCache
from rapidfuzz import fuzz

from app.config import get_settings
from app.db.driver import run_read_records
from app.db.graphio import NotFound
from app.models.ask import (
    Ambiguity,
    AskAnswer,
    AskRequest,
    AskResponse,
    AskRunRequest,
    EntityOption,
    MatchedEntity,
)
from app.nl.followups import IMPACT_INTENTS, SUGGEST, for_result
from app.nl.linker import Candidate, Mention, NameIndex, link, name_index
from app.nl.llm import LLMClient, LLMError, get_llm, model_label
from app.nl.results import to_answer
from app.nl.router import AUTO_RUN, route
from app.nl.schema_info import schema_info
from app.nl.text2cypher import write_query
from app.nl.validator import UnsafeCypher, check_plan, validate_static
from app.templates import TEMPLATES
from app.templates.base import BadParams, Template, default_name, validate
from app.templates.base import run as run_template

CLOSE = 0.05  # candidates this close in score are a real ambiguity
LLM_INTENT = "llm"  # token kind of an AI-written query (never a template name)
_tokens: TTLCache = TTLCache(maxsize=2000, ttl=1800)
_ai_cards: TTLCache = TTLCache(maxsize=500, ttl=600)  # LLM answers per question (quota)



def names_from(idx: NameIndex) -> Any:
    def name(uid: str) -> str:
        n = idx.by_uid.get(uid)
        return default_name(uid) if n is None or n["_label"] in ("Paragraph", "Column") \
            else str(n["name"])
    return name


def option(c: Candidate) -> EntityOption:
    return EntityOption(id=c.id, label=c.label, name=c.name, context=c.context, score=c.score)


def examples_like(question: str, n: int = 4) -> list[str]:
    pool = [e for t in TEMPLATES.values() for e in t.examples]
    return sorted(pool, key=lambda e: -fuzz.token_set_ratio(question.lower(), e.lower()))[:n]


def ambiguity(m: Mention, pick: Candidate, labels: tuple[str, ...]) -> Ambiguity | None:
    """Several different things fit about equally well, and the user hasn't chosen."""
    if m.chosen:
        return None
    close = [c for c in m.candidates if c.label in labels and pick.score - c.score <= CLOSE]
    # A COBOL field and the DB2 column it is stored in are the same data: the field wins (D-042).
    if pick.label == "Field" and all(c.label in ("Field", "Column") for c in close) and \
            sum(1 for c in close if c.label == "Field") == 1:
        return None
    if len(close) < 2:
        return None
    return Ambiguity(text=m.text, options=[option(c) for c in close])


def entity_of(uid: str, idx: NameIndex) -> MatchedEntity | None:
    n = idx.by_uid.get(uid)
    if n is None:
        return None
    c = idx.candidate(n, 1.0)
    return MatchedEntity(text=c.name, alternatives=[], **option(c).model_dump())


def honest(req: AskRequest, mentions: list[Mention], message: str) -> AskResponse:
    """No vetted question fits and no AI query will run: say so, and offer questions that work."""
    sugg = [s.format(x=m.top.name) for m in mentions[:1]
            for s in SUGGEST.get(m.top.label, ())] or examples_like(req.question)
    return AskResponse(
        question=req.question, source="none", suggestions=sugg[:4],
        matchedEntities=[MatchedEntity(text=m.text, alternatives=[option(c) for c in
                                                                  m.candidates[1:6]],
                                       **option(m.top).model_dump()) for m in mentions],
        interpretation="I can't answer that with a vetted question yet.", message=message)


def template_card(req: AskRequest, t: Template, params: dict[str, Any],
                  matched: list[MatchedEntity], ambiguities: list[Ambiguity], confidence: float,
                  idx: NameIndex, routed_by: str = "rules", model: str | None = None,
                  interpretation: str | None = None) -> AskResponse:
    name = names_from(idx)
    try:
        cypher = t.cypher(params)
    except BadParams as exc:
        return AskResponse(question=req.question, source="none", intent=t.intent, title=t.title,
                           interpretation="That question needs two different things.",
                           matchedEntities=matched, message=str(exc),
                           suggestions=list(t.examples))
    auto = routed_by == "rules" and confidence >= AUTO_RUN and not ambiguities
    interpretation = interpretation or t.describe(params, name)
    if ambiguities:  # don't read as if the first option were already chosen
        interpretation = (f"Once you pick which “{ambiguities[0].text}” you mean: "
                          f"{interpretation[0].lower()}{interpretation[1:]}")
    token = None
    if not ambiguities:
        token = uuid.uuid4().hex
        _tokens[token] = (t.intent, params)
    if ambiguities:
        message: str | None = "Pick which one you meant to continue."
    elif routed_by == "ai":
        message = "The AI matched your question to this vetted question. Check it, then press Run."
    else:
        message = None if auto else \
            "I'm not fully sure I understood: check the card, then press Run."
    return AskResponse(
        question=req.question, interpretation=interpretation, source="template",
        intent=t.intent, title=t.title, confidence=confidence, params=params,
        paramSpec=t.specs(params), cypher=cypher, autoRun=auto, queryToken=token,
        runAs=t.run_as, matchedEntities=matched, ambiguities=ambiguities, message=message,
        routedBy="ai" if routed_by == "ai" else "rules", model=model)


async def ask(req: AskRequest) -> AskResponse:
    idx = await name_index()
    mentions = link(req.question, idx, req.choices)
    found, why = route(req.question, mentions)
    if found is None:
        llm = get_llm()
        if llm.enabled:
            return await ask_ai(req, mentions, idx, llm)
        return honest(req, mentions, why or (
            "No vetted question fits this one, and AI-written queries are off (no LLM key is "
            "set in backend/.env). Try one of these:"))
    t = TEMPLATES[found.intent]
    raw: dict[str, Any] = {name: c.id for name, (_, c) in found.entities.items()}
    raw.update({k: v for k, v in found.extra.items() if any(p.name == k for p in t.params)})
    params = validate(t, raw)
    matched, ambiguities = [], []
    for pname, (m, c) in found.entities.items():
        labels = next(p.labels for p in t.params if p.name == pname)
        alts = [option(x) for x in m.candidates if x.id != c.id and x.label in labels][:5]
        matched.append(MatchedEntity(text=m.text, alternatives=alts, **option(c).model_dump()))
        amb = ambiguity(m, c, labels)
        if amb:
            ambiguities.append(amb)
    return template_card(req, t, params, matched, ambiguities, found.confidence, idx)


async def ask_ai(req: AskRequest, mentions: list[Mention], idx: NameIndex,
                 llm: LLMClient) -> AskResponse:
    """No keyword rule fits: the LLM picks a vetted question or writes a validated query (D-050).
    Cards are cached per question for 10 minutes (free-tier quota); nothing here runs a query."""
    key = (req.question.strip().lower(), tuple(sorted(req.choices.items())))
    if key in _ai_cards:
        return _ai_cards[key].model_copy(update={"question": req.question})
    label = model_label(llm)
    try:
        res = await write_query(req.question, mentions, idx, llm)
    except LLMError as exc:  # not cached: the service may be back in a minute
        return honest(req, mentions, f"No vetted question fits this one, and the AI couldn't "
                                     f"help: {exc}. Try one of these:")
    if res.kind == "template" and res.template is not None:
        matched = [e for p in res.template.entity_params()
                   if (uid := res.params.get(p.name)) and (e := entity_of(uid, idx))]
        card = template_card(req, res.template, res.params, matched, [], 0.7, idx,
                             routed_by="ai", model=label)
    elif res.kind == "cypher" and res.checked is not None:
        token = uuid.uuid4().hex
        _tokens[token] = (LLM_INTENT, {"cypher": res.checked.cypher,
                                       "params": res.checked.params,
                                       "interpretation": res.interpretation})
        card = AskResponse(
            question=req.question, source="llm", intent=LLM_INTENT, title="AI-written query",
            interpretation=res.interpretation or "An AI-written query: check the Cypher below.",
            matchedEntities=[MatchedEntity(text=m.text, alternatives=[option(c) for c in
                                                                      m.candidates[1:6]],
                                           **option(m.top).model_dump()) for m in mentions],
            confidence=0.6, params=res.checked.params, cypher=res.checked.cypher,
            checks=res.checked.checks, autoRun=False, queryToken=token, routedBy="ai",
            model=label, message="Written by AI from your question. It passed the safety "
                                 "checks; read the query, then press Run.")
    elif res.kind == "none":
        card = honest(req, mentions, f"The AI says this graph can't answer that"
                                     f"{': ' + res.reason if res.reason else ''}. "
                                     f"Try one of these:")
    else:
        card = honest(req, mentions, f"The AI's query didn't pass the safety checks "
                                     f"({res.reason}), so nothing was run. Try one of these:")
    card.model = label
    card.routedBy = "ai"
    _ai_cards[key] = card
    return card


async def run(req: AskRunRequest) -> AskAnswer:
    if req.queryToken:
        stored = _tokens.get(req.queryToken)
        if stored is None:
            raise NotFound("That question has expired. Ask it again.")
        intent, params = stored
        if intent == LLM_INTENT:
            if req.params:
                raise BadParams("An AI-written query can't be edited. Ask again in other words.")
            return await run_llm(params)
        if req.params:  # edited settings on top of the stored ones, validated again
            params = validate(TEMPLATES[intent], {**params, **req.params})
    else:
        if not req.intent or req.intent not in TEMPLATES:
            raise BadParams("Unknown question type")
        intent = req.intent
        params = validate(TEMPLATES[intent], req.params)
    t: Template = TEMPLATES[intent]
    idx = await name_index()
    for p in t.entity_params():
        uid = params.get(p.name)
        if uid and uid not in idx.by_uid:
            raise NotFound(f"No such item: {uid}")
    name = names_from(idx)
    answer = await run_template(t, params, name)
    answer.interpretation = t.describe(params, name)
    answer.followUps = await answer_follow_ups(answer, skip=frozenset({intent}))
    return answer


async def answer_follow_ups(answer: AskAnswer, skip: frozenset[str] = frozenset()) -> list[str]:
    """Next questions about the answer's subject and the riskiest items in it (D-065).
    Impact questions open the impact map, whose own follow-ups skip the impact intents."""
    if answer.runAs == "impact":
        skip = skip | IMPACT_INTENTS
    return await for_result(answer.anchor, answer.nodes, answer.edges, skip)


async def run_llm(stored: dict[str, Any]) -> AskAnswer:
    """Run a stored AI-written query. It was validated when the card was made; it is validated
    again here (static checks and EXPLAIN), then run read-only with a timeout (D-051)."""
    s = get_settings()
    schema = await schema_info()
    try:
        checked = validate_static(stored["cypher"], stored["params"], schema.labels,
                                  schema.rel_types, s.max_depth, s.max_limit)
        checked = await check_plan(checked)
    except UnsafeCypher as exc:
        raise BadParams(f"The query no longer passes the safety checks: {exc}") from exc
    keys, rows, more = await run_read_records(checked.cypher, checked.params, s.max_limit)
    answer = await to_answer(keys, rows, more, checked.cypher, checked.params,
                             stored.get("interpretation", ""))
    answer.followUps = await answer_follow_ups(answer)
    return answer
