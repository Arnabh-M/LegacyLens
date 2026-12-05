"""high_risk: the riskiest programs, optionally within a business area or program group."""

from __future__ import annotations

from typing import Any

from app.db.queries import RISK_FACTORS
from app.models.ask import AskAnswer
from app.templates.base import Names, Param, Template, key_of, label_of

WHERE = {None: "", "Domain": "WHERE b.domain = $scope\n", "Module": "WHERE b.module = $scope\n"}


def cypher(p: dict[str, Any]) -> str:
    return ("MATCH (b:Program)\n" + WHERE[label_of(p.get("scope"))] +
            "RETURN b{.*, _label: 'Program'} AS n, 1 AS hop, 'downstream' AS dir, [] AS edges\n"
            "ORDER BY b.riskScore DESC, b.name\nLIMIT $top")


def bind(p: dict[str, Any]) -> dict[str, Any]:
    return {"scope": key_of(p["scope"]) if p.get("scope") else None, "top": p["top"]}


def note(r: dict[str, Any]) -> str:
    n = r["n"]
    biggest = max(RISK_FACTORS, key=lambda f: float(n.get(f[0]) or 0))
    return (f"Risk {n.get('riskScore')} ({n.get('riskBand')}), mostly {biggest[1].lower()}: "
            f"{n.get(biggest[2])}. Module {n.get('module')}")


def describe(p: dict[str, Any], name: Names) -> str:
    where = f" in {name(p['scope'])}" if p.get("scope") else ""
    return (f"Rank the programs{where} by risk score (callers, programs called, call depth, "
            f"rules touched, shared tables written, unresolved calls) and show the top "
            f"{p['top']}.")


def summarize(a: AskAnswer, p: dict[str, Any], name: Names) -> str:
    if not a.rows:
        return "No programs found there."
    top = a.rows[0]
    where = f" in {name(p['scope'])}" if p.get("scope") else ""
    high = sum(1 for n in a.nodes if n.props.get("riskBand") == "high")
    med = sum(1 for n in a.nodes if n.props.get("riskBand") == "medium")
    return (f"The riskiest program{where} is {top.name} (risk {top.riskScore}). Of the top "
            f"{len(a.rows)}, {high} {'is' if high == 1 else 'are'} high risk and {med} medium.")


TEMPLATE = Template(
    intent="high_risk", title="Riskiest programs",
    params=(Param("scope", "entity", "Within (optional)", labels=("Domain", "Module"),
                  required=False),
            Param("top", "int", "How many", default=10, lo=1, hi=50)),
    examples=("Show the riskiest programs in Loans.", "What are the 5 riskiest programs?",
              "Which programs in ACCOUNTS-CORE are high risk?"),
    describe=describe, cypher=cypher, summarize=summarize, anchor="scope", note=note, bind=bind)
