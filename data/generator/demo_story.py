"""Plants the CUST-ACCT-NO demo story (BUILD_PLAN Section 8). These numbers must hold exactly:

* Field CUST-ACCT-NO (PIC 9(10)) defined in copybook CUSTREC.
* CUSTREC included by 30 programs; 25 of them use CUST-ACCT-NO in a paragraph, 5 only include it.
* CUST-ACCT-NO maps to 3 columns in 3 tables (CUST_MASTER, ACCT_BAL, TXN_HIST).
* 6 business rules govern the field / those tables (and are implemented in field-using paragraphs).
* 4 batch jobs run affected programs. 2 unresolved (dynamic) calls from affected programs.
* A few inferred edges in the blast radius. ACCTUPD has high fan-in and a rich summary.
* A path LNCALC01 -> LNACCT01 -> ACCTINQ -> CUST_MASTER exists.

The "affected programs" of the field are exactly the 30 includers: the random generator never
lets any other program include CUSTREC, touch the 3 tables, use the field, run in those jobs,
or own an unresolved call from inside this set.
"""

from __future__ import annotations

from generator import relations, skeleton, vocab
from generator.context import Ctx
from generator.graph import uid

N_AFFECTED, N_INCLUDE_ONLY = 30, 5
FIXED_AFFECTED = ["ACCTUPD", "ACCTVAL", "ACCTINQ", "ACCTOPEN", "ACCTCLS", "ACCTSTMT", "ACCTRECN",
                  "ACCTSYNC", "ACCTINT1", "PAYPOST", "CRDAUTH", "KYCVAL"]
EXTRA_POOL_MODULES = {"ACCOUNTS-CORE", "ACCOUNTS-INTEREST", "ACCOUNTS-STATEMENTS",
                      "ACCOUNTS-ARCHIVE", "PAYMENTS-POSTING", "CARDS-BILLING",
                      "REPORTING-REGULATORY", "KYC-ONBOARDING"}
PREFERRED_PARAS = ["2200-READ-ACCOUNT", "2400-LOOKUP-CUSTOMER", "2100-VALIDATE-INPUT",
                   "3000-UPDATE-BAL"]
WRITERS_OF_FIELD = {"ACCTUPD", "ACCTOPEN", "PAYPOST", "ACCTSYNC"}

# (program, rel, table, confidence)
TABLE_ACCESS = [
    ("ACCTUPD", "READS", "CUST_MASTER", "certain"), ("ACCTUPD", "WRITES", "ACCT_BAL", "certain"),
    ("ACCTUPD", "WRITES", "TXN_HIST", "certain"), ("ACCTINQ", "READS", "CUST_MASTER", "certain"),
    ("ACCTINQ", "READS", "ACCT_BAL", "certain"), ("ACCTVAL", "READS", "CUST_MASTER", "certain"),
    ("ACCTOPEN", "WRITES", "CUST_MASTER", "certain"),
    ("ACCTSYNC", "WRITES", "CUST_MASTER", "certain"),
    ("PAYPOST", "WRITES", "ACCT_BAL", "certain"), ("PAYPOST", "WRITES", "TXN_HIST", "certain"),
    ("ACCTSTMT", "READS", "TXN_HIST", "inferred"), ("ACCTRECN", "READS", "ACCT_BAL", "certain"),
    ("ACCTINT1", "READS", "ACCT_BAL", "certain"), ("CRDAUTH", "READS", "ACCT_BAL", "certain"),
]


def select(ctx: Ctx) -> None:
    """Choose the 30 affected / 25 users / 5 include-only programs (before random edges)."""
    rng, demo = ctx.rng, ctx.demo
    pool = sorted(p.name for p in ctx.progs.values()
                  if p.module in EXTRA_POOL_MODULES and p.name not in vocab.FIXED_PROGRAMS)
    extra = rng.sample(pool, N_AFFECTED - len(FIXED_AFFECTED))
    demo.affected = set(FIXED_AFFECTED) | set(extra)
    demo.include_only = set(rng.sample(sorted(extra), N_INCLUDE_ONLY))
    demo.users = demo.affected - demo.include_only


def plant_structure(ctx: Ctx) -> None:
    """Edges that must exist before random CALLs are added (so they keep their confidence)."""
    rng, p = ctx.rng, ctx.progs
    for name in sorted(ctx.demo.affected):
        relations.add_include(ctx, p[name], ctx.demo.copybook)

    relations.add_call(ctx, p["LNCALC01"], p["LNACCT01"])
    relations.add_call(ctx, p["LNACCT01"], p["ACCTINQ"])
    relations.add_call(ctx, p["ACCTUPD"], p["ACCTVAL"])
    relations.add_call(ctx, p["ACCTUPD"], p["ACCTINQ"])  # reads the account before updating
    relations.add_call(ctx, p["ACCTSYNC"], p["KYCVAL"], confidence="inferred")
    relations.add_call(ctx, p["CRDAUTH"], p["ACCTINQ"], confidence="inferred")
    relations.add_call(ctx, p["ACCTOPEN"], p["ACCTVAL"], confidence="inferred",
                       reason="CALL WS-VAL-PGM; WS-VAL-PGM only ever holds 'ACCTVAL'")

    # ACCTUPD is the hub: many drivers across the bank call it (BUILD_PLAN shows "fan-in 31").
    callers = [q for q in sorted(p.values(), key=lambda q: q.name)
               if q.order < p["ACCTUPD"].order]
    for q in rng.sample(callers, 28):
        relations.add_call(ctx, q, p["ACCTUPD"])

    cards = [q.name for q in ctx.progs_in(domain="CARDS")]
    relations.add_unresolved(ctx, p["ACCTUPD"], hint="CALL WS-PGM-NAME", kind="dynamic_call",
                             reason="WS-PGM-NAME has 2 possible values",
                             candidates=["LNACCT01", rng.choice(cards)])
    relations.add_unresolved(ctx, p["PAYPOST"], hint="CALL WS-ROUTE-PGM", kind="dynamic_call",
                             reason="WS-ROUTE-PGM is read from a routing parameter file "
                                    "at run time",
                             candidates=[])


def plant_story(ctx: Ctx) -> None:
    """Field usage, column mappings and table access for the story (after random edges)."""
    g, rng, demo, p = ctx.g, ctx.rng, ctx.demo, ctx.progs
    inferred_users = set(rng.sample(sorted(demo.users - set(FIXED_AFFECTED)), 2))
    extra_writers = set(rng.sample(sorted(demo.users - WRITERS_OF_FIELD), 2))
    for name in sorted(demo.users):
        prog = p[name]
        by_name = {para[0]: para for para in prog.body_paras()}
        first = next((by_name[n] for n in PREFERRED_PARAS if n in by_name),
                     rng.choice(prog.body_paras()))
        chosen = [first]
        others = [x for x in prog.body_paras() if x != first]
        if others and rng.random() < 0.3:
            chosen.append(rng.choice(others))
        mode = "write" if name in WRITERS_OF_FIELD | extra_writers else "read"
        for i, para in enumerate(chosen):
            conf = "inferred" if name in inferred_users and i == 0 else "certain"
            relations.add_use(ctx, prog, para, demo.field, mode=mode, confidence=conf)
            demo.field_paras.add(prog.para_uid(para[0]))

    field_uid = uid("Field", demo.field)
    for table, col in demo.columns:
        c = skeleton.add_column(ctx, table, col, "DECIMAL(10,0)",
                                **skeleton.sensitive(demo.field))
        g.add_rel("MAPS_TO", field_uid, c, evidence=f"DCLGEN/{table}.cpy:7")

    for name, rel, table, conf in TABLE_ACCESS:
        relations.add_access(ctx, p[name], rel, table, confidence=conf)
    readers = rng.sample(sorted(demo.users - {n for n, *_ in TABLE_ACCESS}), 6)
    for i, name in enumerate(readers):
        relations.add_access(ctx, p[name], "READS", rng.choice(demo.tables),
                             confidence="inferred" if i == 0 else "certain")


def plant_rules(ctx: Ctx) -> None:
    """The 6 story rules, as BR-001..BR-006. Each is implemented in a field-using paragraph."""
    g, demo = ctx.g, ctx.demo
    for i, (text, (label, target), program) in enumerate(vocab.DEMO_RULES, start=1):
        rid = f"BR-{i:03d}"
        r = g.add_node("BusinessRule", rid, rid, text=text, domain="ACCOUNTS")
        g.add_rel("GOVERNS", r, uid(label, target), evidence=f"rules/{rid}.md")
        prog = ctx.progs[program]
        para = next(x for x in prog.body_paras() if prog.para_uid(x[0]) in demo.field_paras)
        _, line = ctx.line_in(prog, para)
        g.add_rel("IMPLEMENTED_IN", r, prog.para_uid(para[0]), evidence=f"{prog.name}.cbl:{line}")


def plant_jobs(ctx: Ctx) -> None:
    for name, (freq, programs) in vocab.DEMO_JOBS.items():
        relations.add_job(ctx, name, freq, programs)
    for tid, program in vocab.DEMO_TRANSACTIONS.items():
        relations.add_transaction(ctx, tid, program)
