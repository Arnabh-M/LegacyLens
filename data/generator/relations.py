"""Random (background) relationships. Every function here respects ctx.demo exclusions so
the planted demo-story numbers stay exact."""

from __future__ import annotations

from generator import vocab
from generator.context import Ctx, Prog
from generator.graph import uid

DYNAMIC_VARS = ["WS-PGM-NAME", "WS-RTN-PGM", "WS-EXIT-PGM", "WS-LINK-PGM", "WS-CALL-PGM"]
EXTERNAL_ROUTINES = ["MQPUT1", "CEEDAYS", "DSNTIAR", "EZASOKET"]


def pick_orphans(ctx: Ctx, n: int = 6) -> None:
    """Programs nobody calls, runs or invokes (dead-code candidates)."""
    pool = [p.name for p in ctx.progs.values()
            if p.name not in vocab.FIXED_PROGRAMS and p.name not in ctx.demo.affected]
    ctx.orphans = set(ctx.rng.sample(sorted(pool), n))


def includes(ctx: Ctx) -> None:
    rng = ctx.rng
    by_domain: dict[str, list[str]] = {}
    for cb, dom in ctx.cb_domain.items():
        if cb != ctx.demo.copybook:
            by_domain.setdefault(dom, []).append(cb)
    for p in ctx.progs.values():
        own = by_domain[p.domain]
        chosen = rng.sample(own, min(len(own), rng.randint(1, 3)))
        chosen.append("COMMAREA" if p.type == "online" else rng.choice(["DATEWRK", "ERRMSG"]))
        if rng.random() < 0.3:
            chosen.append("AUDITREC")
        for cb in chosen:
            add_include(ctx, p, cb)


def add_include(ctx: Ctx, p: Prog, cb: str, line: int | None = None) -> None:
    if ctx.g.add_rel("INCLUDES", p.uid, uid("Copybook", cb),
                     evidence=f"{p.name}.cbl:{line or ctx.rng.randint(40, 170)}"):
        ctx.includes.setdefault(p.name, []).append(cb)


def table_access(ctx: Ctx) -> None:
    """READS/WRITES to DB2 tables (never the demo tables: the story plants those)."""
    g, rng = ctx.g, ctx.rng
    tables = sorted(t for t in ctx.table_domain if t not in ctx.demo.tables)
    for p in ctx.progs.values():
        own = [t for t in tables if ctx.table_domain[t] == p.domain]
        common = [t for t in tables if ctx.table_domain[t] == "COMMON"]

        def pick(own: list[str] = own, common: list[str] = common) -> str:
            r = rng.random()
            pool = own if r < 0.7 and own else common if r < 0.9 else tables
            return rng.choice(pool)

        for _ in range(rng.randint(1, 3)):
            add_access(ctx, p, "READS", pick())
        for _ in range(rng.randint(0, 2) if p.type == "batch" else rng.randint(0, 1)):
            add_access(ctx, p, "WRITES", rng.choice(own or tables))
    if "SQLCA" in ctx.cb_domain:  # every program that touches DB2 includes SQLCA
        for p in ctx.progs.values():
            if g.out("READS", p.uid) or g.out("WRITES", p.uid):
                add_include(ctx, p, "SQLCA", line=rng.randint(20, 40))


def add_access(ctx: Ctx, p: Prog, rel: str, table: str, confidence: str | None = None) -> None:
    conf = confidence or ("inferred" if ctx.rng.random() < 0.03 else "certain")
    para, ev = ctx.evidence(p)
    ctx.g.add_rel(rel, p.uid, uid("Table", table), confidence=conf, evidence=ev, paragraph=para,
                  reason="Dynamic SQL; table name resolved from WS-TBL-NAME"
                  if conf == "inferred" else "")


def field_usage(ctx: Ctx) -> None:
    """Paragraphs use fields from the copybooks their program includes."""
    rng = ctx.rng
    for p in ctx.progs.values():
        pool = sorted({f for cb in ctx.includes.get(p.name, []) for f in ctx.cb_fields[cb]
                       if f != ctx.demo.field})
        if not pool:
            continue
        for para in p.body_paras():
            for fname in rng.sample(pool, min(len(pool), rng.randint(1, 3))):
                add_use(ctx, p, para, fname)


def add_use(ctx: Ctx, p: Prog, para: tuple[str, int, int], fname: str, *,
            mode: str | None = None, confidence: str | None = None) -> None:
    rng = ctx.rng
    conf = confidence or ("inferred" if rng.random() < 0.03 else "certain")
    _, line = ctx.line_in(p, para)
    ctx.g.add_rel("USES_FIELD", p.para_uid(para[0]), uid("Field", fname), confidence=conf,
                  evidence=f"{p.name}.cbl:{line}", mode=mode or ("write" if rng.random() < 0.3
                                                                 else "read"),
                  reason="Accessed through a REDEFINES; usage inferred" if conf == "inferred"
                  else "")


def calls(ctx: Ctx) -> None:
    """Program-to-program CALLs, clustered by module so Louvain finds communities, and always
    pointing to a higher call layer (drivers -> services -> utilities), so the graph is a DAG."""
    rng = ctx.rng
    progs = sorted(ctx.progs.values(), key=lambda p: p.name)
    callable_ = [p for p in progs if p.name not in ctx.orphans]
    has_unresolved: set[str] = set()  # at most one random unresolved call per program
    for p in progs:
        n = rng.randint(2, 4) if p.type == "batch" else rng.randint(1, 3)
        if p.tier == 0:
            n += rng.randint(1, 2)  # drivers orchestrate several steps
        for _ in range(n):
            r = rng.random()
            if r < 0.90:
                pool = [q for q in callable_ if q.module == p.module]
            elif r < 0.97:
                pool = [q for q in callable_ if q.domain == p.domain and q.module != p.module]
            else:
                pool = [q for q in callable_ if q.domain != p.domain]
            pool = [q for q in pool if q.tier > p.tier]
            if not pool:
                continue
            roll = rng.random()
            if p.name not in ctx.demo.affected and p.name not in has_unresolved and roll < 0.02:
                add_unresolved(ctx, p)
                has_unresolved.add(p.name)
            elif roll < 0.07:
                add_call(ctx, p, rng.choice(pool), confidence="inferred")
            else:
                add_call(ctx, p, rng.choice(pool))


def ensure_entry_points(ctx: Ctx) -> None:
    """Only the chosen orphans may be unreachable: give every other program a caller unless a
    job or transaction already runs it. The caller sits earlier in the call order (keeping the
    graph acyclic) and is taken from the same module if possible, else the domain, else any."""
    g, rng = ctx.g, ctx.rng
    reached = {r["to_uid"] for t in ("CALLS", "RUNS", "INVOKES") for r in g.rels.get(t, [])}
    everyone = sorted(ctx.progs.values(), key=lambda p: p.name)
    for p in everyone:
        if p.name in ctx.orphans or p.uid in reached:
            continue
        earlier = [q for q in everyone if q.order < p.order]
        for pool in ([q for q in earlier if q.module == p.module],
                     [q for q in earlier if q.domain == p.domain], earlier):
            if pool:
                add_call(ctx, rng.choice(pool), p)
                break


def add_call(ctx: Ctx, p: Prog, q: Prog, *, confidence: str = "certain",
             reason: str = "") -> None:
    para, ev = ctx.evidence(p)
    if confidence == "inferred" and not reason:
        reason = f"Target resolved from WS-PGM-NAME (1 known value: '{q.name}')"
    ctx.g.add_rel("CALLS", p.uid, q.uid, confidence=confidence, evidence=ev, paragraph=para,
                  reason=reason)


def add_unresolved(ctx: Ctx, p: Prog, *, hint: str | None = None, kind: str | None = None,
                   reason: str | None = None, candidates: list[str] | None = None) -> None:
    rng = ctx.rng
    if kind is None:
        kind = rng.choices(["dynamic_call", "external", "cics"], weights=[6, 2, 2])[0]
    if hint is None:
        if kind == "dynamic_call":
            var = rng.choice(DYNAMIC_VARS)
            hint, reason = f"CALL {var}", f"{var} is set at run time"
            same = [q.name for q in ctx.progs_in(domain=p.domain) if q.name != p.name]
            candidates = rng.sample(same, min(len(same), rng.randint(1, 2)))
        elif kind == "external":
            hint = f"CALL '{rng.choice(EXTERNAL_ROUTINES)}'"
            reason = "External routine; no source in the inventory"
        else:
            hint = f"EXEC CICS LINK PROGRAM({rng.choice(DYNAMIC_VARS)})"
            reason = "CICS LINK target held in a variable"
    ctx.unknown_seq += 1
    key = f"U{ctx.unknown_seq:03d}"
    u = ctx.g.add_node("Unknown", key, hint, hint=hint, kind=kind, reason=reason or "",
                       candidates=candidates or [])
    para, ev = ctx.evidence(p)
    ctx.g.add_rel("CALLS", p.uid, u, confidence="unresolved", evidence=ev, paragraph=para,
                  reason=reason or "")


def rules(ctx: Ctx, first_id: int) -> None:
    """Background business rules: govern domain tables/fields, implemented in paragraphs."""
    g, rng, demo = ctx.g, ctx.rng, ctx.demo
    n = first_id
    for domain, texts in vocab.RULES.items():
        tables = [t for t, d in ctx.table_domain.items()
                  if d in (domain, "COMMON") and t not in demo.tables]
        fields = [f for cb, d in ctx.cb_domain.items() if d == domain
                  for f in ctx.cb_fields[cb] if f != demo.field]
        paras = [(p, para) for p in ctx.progs_in(domain=domain) for para in p.body_paras()
                 if p.para_uid(para[0]) not in demo.field_paras]
        for text in texts:
            rid = f"BR-{n:03d}"
            n += 1
            r = g.add_node("BusinessRule", rid, rid, text=text, domain=domain)
            for _ in range(rng.randint(1, 2)):
                target = (uid("Table", rng.choice(tables)) if rng.random() < 0.6
                          else uid("Field", rng.choice(fields)))
                g.add_rel("GOVERNS", r, target, evidence=f"rules/{rid}.md")
            for p, para in rng.sample(paras, rng.randint(1, 2)):
                _, line = ctx.line_in(p, para)
                conf = "inferred" if rng.random() < 0.1 else "certain"
                g.add_rel("IMPLEMENTED_IN", r, p.para_uid(para[0]), confidence=conf,
                          evidence=f"{p.name}.cbl:{line}",
                          reason="Matched by rule-mining heuristics" if conf == "inferred" else "")


def jobs_and_transactions(ctx: Ctx, n_jobs: int = 36, n_txns: int = 23) -> None:
    g, rng, demo = ctx.g, ctx.rng, ctx.demo
    excluded = demo.affected | ctx.orphans
    domains = list(vocab.DOMAINS)
    made = 0
    while made < n_jobs:
        domain, freq = rng.choice(domains), rng.choice(list(vocab.JOB_FREQ))
        name = f"{freq}-{vocab.DOMAIN_JOB_TOKEN[domain]}-{rng.choice(vocab.JOB_ACTIONS)}"
        pool = _entry_pool([p for p in ctx.progs_in(domain=domain, type_="batch")
                            if p.name not in excluded])
        if g.has_node(uid("Job", name)) or not pool:
            continue
        add_job(ctx, name, freq, [p.name for p in rng.sample(pool, min(len(pool),
                                                                      rng.randint(1, 4)))])
        made += 1

    codes = {"ACCOUNTS": "AC", "LOANS": "LN", "CARDS": "CR", "PAYMENTS": "PY", "KYC": "KY",
             "REPORTING": "RP", "TREASURY": "TR"}
    seq = {c: 2 if c == "AC" else 0 for c in codes.values()}  # AC01/AC02 are the demo's
    made = 0
    while made < n_txns:
        domain = rng.choice(domains)
        pool = _entry_pool([p for p in ctx.progs_in(domain=domain, type_="online")
                            if p.name not in excluded])
        if not pool:
            continue
        code = codes[domain]
        seq[code] += 1
        add_transaction(ctx, f"{code}{seq[code]:02d}", rng.choice(pool).name)
        made += 1


def _entry_pool(progs: list[Prog]) -> list[Prog]:
    """Jobs and transactions start drivers (call layers 0-1) when the domain has any."""
    return [p for p in progs if p.tier <= 1] or progs


def add_job(ctx: Ctx, name: str, freq: str, programs: list[str]) -> None:
    member = name.replace("-", "")[:8]
    j = ctx.g.add_node("Job", name, name, schedule=vocab.JOB_FREQ[freq], member=f"{member}.jcl")
    for i, prog in enumerate(programs, start=1):
        ctx.g.add_rel("RUNS", j, uid("Program", prog), evidence=f"{member}.jcl:{10 + i * 12}",
                      step=f"STEP{i * 10:03d}")


def add_transaction(ctx: Ctx, tid: str, program: str) -> None:
    prog = ctx.progs[program]
    t = ctx.g.add_node("Transaction", tid, tid,
                       description=f"Online {ctx.module_obj[prog.module]} transaction")
    ctx.g.add_rel("INVOKES", t, prog.uid, evidence=f"CSD:{tid}")
