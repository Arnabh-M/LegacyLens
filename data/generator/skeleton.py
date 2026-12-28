"""Structural nodes: system, domains, modules, programs, paragraphs, copybooks, fields,
tables and columns (plus the containment relationships between them)."""

from __future__ import annotations

from typing import Any

from generator import vocab
from generator.context import Ctx, Prog
from generator.graph import uid

# Paragraphs some fixed programs must have, so the demo story reads naturally.
FIXED_PARAS = ["2100-VALIDATE-INPUT", "2200-READ-ACCOUNT", "3000-UPDATE-BAL", "3100-WRITE-AUDIT"]

# Call layers of the fixed programs, chosen so every CALL the demo story plants points to a
# higher layer (LNCALC01 -> LNACCT01 -> ACCTINQ, ACCTUPD -> ACCTVAL, ...). Others are random.
FIXED_TIERS = {"LNCALC01": 1, "LNACCT01": 2, "ACCTINQ": 3, "ACCTUPD": 1, "ACCTVAL": 4,
               "ACCTSYNC": 1, "KYCVAL": 4, "CRDAUTH": 2, "ACCTOPEN": 1, "PAYPOST": 1,
               "ACCTCLS": 1, "ACCTSTMT": 1, "ACCTRECN": 1, "ACCTINT1": 1}
TIER_WEIGHTS = [2, 3, 3, 3, 2, 2]  # layers 0..5


def build_hierarchy(ctx: Ctx) -> None:
    g, rng = ctx.g, ctx.rng
    system = g.add_node("System", "LEGACY-BANK", "LEGACY-BANK",
                        description="Core banking platform (IBM z/OS, COBOL, CICS, DB2).",
                        source="synthetic")
    fixed_by_module: dict[str, list[str]] = {}
    for name, (module, _, _) in vocab.FIXED_PROGRAMS.items():
        fixed_by_module.setdefault(module, []).append(name)

    used: set[str] = set(vocab.FIXED_PROGRAMS)
    for domain, (prefix, desc, modules) in vocab.DOMAINS.items():
        d = g.add_node("Domain", domain, domain, description=desc)
        g.add_rel("HAS_DOMAIN", system, d, evidence="catalog/system.yaml")
        for module, obj in modules:
            ctx.module_domain[module], ctx.module_obj[module] = domain, obj
            m = g.add_node("Module", module, module, domain=domain, description=f"{obj} processing")
            g.add_rel("HAS_MODULE", d, m, evidence=f"catalog/{domain.lower()}.yaml")
            names = list(fixed_by_module.get(module, []))
            target = rng.randint(10, 14)
            while len(names) < target:
                verb = rng.choice(list(vocab.VERBS))
                cand = f"{prefix}{verb}{rng.randint(1, 99):02d}"
                if len(cand) <= 8 and cand not in used:
                    used.add(cand)
                    names.append(cand)
            for name in names:
                _add_program(ctx, name, module, domain, obj, m)


def _add_program(ctx: Ctx, name: str, module: str, domain: str, obj: str, module_uid: str) -> None:
    g, rng = ctx.g, ctx.rng
    if name in vocab.FIXED_PROGRAMS:
        _, ptype, summary = vocab.FIXED_PROGRAMS[name]
        middle = sorted(set(FIXED_PARAS) | set(rng.sample(vocab.PARA_MIDDLE, 1)))
    else:
        verb = name[2:-2]
        template, ptype = vocab.VERBS[verb]
        if verb == "UPD":
            ptype = rng.choice(["online", "batch"])
        summary = template.format(obj=obj)
        summary = summary[0].upper() + summary[1:]
        if ptype == "batch":
            summary += rng.choice([" Runs as part of the overnight batch.", " Scheduled by JCL.",
                                   " Restartable from the last checkpoint.", ""])
        middle = sorted(rng.sample(vocab.PARA_MIDDLE, rng.randint(2, 4)))

    line = rng.randint(180, 420)  # after IDENTIFICATION/ENVIRONMENT/DATA divisions
    paras: list[tuple[str, int, int]] = []
    for pname in [*vocab.PARA_FIRST, *middle, vocab.PARA_LAST]:
        length = 6 if pname == vocab.PARA_LAST else rng.randint(25, 120)
        paras.append((pname, line, line + length - 1))
        line += length
    tier = FIXED_TIERS.get(name)
    if tier is None:
        tier = rng.choices(range(len(TIER_WEIGHTS)), weights=TIER_WEIGHTS)[0]
    prog = Prog(name=name, module=module, domain=domain, type=ptype, paras=paras, tier=tier)
    ctx.progs[name] = prog

    p = g.add_node("Program", name, name, type=ptype, loc=line + 4, summary=summary,
                   module=module, domain=domain, file=f"{name}.cbl")
    g.add_rel("CONTAINS", module_uid, p, evidence=f"inventory/{module}.lst")
    for pname, start, end in paras:
        para = g.add_node("Paragraph", f"{name}.{pname}", pname, program=name,
                          startLine=start, endLine=end)
        g.add_rel("CONTAINS", p, para, evidence=f"{name}.cbl:{start}")


def build_copybooks(ctx: Ctx) -> None:
    g, rng = ctx.g, ctx.rng
    taken: set[str] = set()
    for cb, prefix, domain in vocab.COPYBOOKS:
        ctx.cb_domain[cb] = domain
        c = g.add_node("Copybook", cb, cb, domain=domain, file=f"{cb}.cpy")
        if cb == "SQLCA":
            specs = vocab.SQLCA_FIELDS
        else:
            attrs = [a for a in vocab.ATTRIBUTES if not (cb == "CUSTREC" and a[0] == "ACCT-NO")]
            specs = [(vocab.field_name(prefix, a), k)
                     for a, k in rng.sample(attrs, rng.randint(12, 20))]
            if cb == "CUSTREC":  # demo field: always present, defined first
                specs.insert(0, (ctx.demo.field, "num10"))
        line, names = 12, []
        for fname, kind in specs:
            if fname in taken:
                continue
            taken.add(fname)
            pic, length, _ = vocab.pic_for(kind)
            f = g.add_node("Field", fname, fname, pic=pic, length=length, copybook=cb,
                           level="05", kind=kind, **sensitive(fname))
            g.add_rel("DEFINES", c, f, evidence=f"{cb}.cpy:{line}")
            names.append(fname)
            line += rng.randint(1, 3)
        ctx.cb_fields[cb] = names


def build_tables(ctx: Ctx) -> None:
    """Tables with columns derived from a source copybook; fields MAP_TO their columns."""
    g, rng, demo = ctx.g, ctx.rng, ctx.demo
    reserved = {(t, c) for t, c in demo.columns}
    for table, schema, cb, domain in vocab.TABLES:
        ctx.table_domain[table] = domain
        t = g.add_node("Table", table, table, schema=schema, domain=domain)
        candidates = [f for f in ctx.cb_fields[cb] if f != demo.field]
        chosen = rng.sample(candidates, min(len(candidates), rng.randint(6, 10)))
        line = 3
        for fname in sorted(chosen, key=ctx.cb_fields[cb].index):
            col = fname.lower().replace("-", "_")
            if (table, col) in reserved or g.has_node(uid("Column", f"{table}.{col}")):
                continue
            _, _, col_type = vocab.pic_for(g.node(uid("Field", fname))["kind"])
            c = _add_column(ctx, t, table, col, col_type, line, **sensitive(fname))
            conf = "inferred" if rng.random() < 0.03 else "certain"
            g.add_rel("MAPS_TO", uid("Field", fname), c, confidence=conf,
                      evidence=f"DCLGEN/{table}.cpy:{line + 4}",
                      reason="Host variable matched by name only" if conf == "inferred" else "")
            line += 1
        for col, col_type in (("created_ts", "TIMESTAMP"), ("updated_by", "CHAR(8)")):
            _add_column(ctx, t, table, col, col_type, line)
            line += 1


def sensitive(field: str) -> dict[str, bool]:
    """`sensitive=True` for identity and money fields; nothing otherwise, so the CSV cell is
    empty and the loader leaves the property absent ("not sensitive")."""
    return {"sensitive": True} if vocab.is_sensitive(field) else {}


def _add_column(ctx: Ctx, table_uid: str, table: str, col: str, col_type: str, line: int,
                **props: Any) -> str:
    c = ctx.g.add_node("Column", f"{table}.{col}", col, type=col_type, table=table, **props)
    ctx.g.add_rel("HAS_COLUMN", table_uid, c, evidence=f"DDL/{table}.sql:{line}")
    return c


def add_column(ctx: Ctx, table: str, col: str, col_type: str, **props: Any) -> str:
    """Used by the demo story to add its reserved columns."""
    t = uid("Table", table)
    line = 3 + len(ctx.g.out("HAS_COLUMN", t))
    return _add_column(ctx, t, table, col, col_type, line, **props)
