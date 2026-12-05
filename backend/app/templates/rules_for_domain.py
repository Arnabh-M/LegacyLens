"""rules_for_domain: the business rules of a business area (or of a program group's area), as
plain sentences, with what each one governs."""

from __future__ import annotations

from typing import Any

from app.models.ask import AskAnswer
from app.templates.base import RELS, Names, Param, Template, key_of, label_of, plural

CYPHER = """MATCH (rule:BusinessRule) WHERE rule.domain = $domain
CALL (rule) {
  RETURN rule AS b, 1 AS hop, rule.text AS note, [] AS rels
  UNION ALL
  MATCH (rule)-[r:GOVERNS]->(b)
  RETURN b, 2 AS hop, 'Governed by ' + rule.name AS note, [r] AS rels
}
RETURN b{.*, _label: labels(b)[0]} AS n, hop, 'downstream' AS dir, note, @RELS AS edges
ORDER BY hop, b.name
LIMIT $limit""".replace("@RELS", RELS)


def domain_of(p: dict[str, Any]) -> dict[str, Any]:
    """A Domain's name is its key; a Module's key starts with its domain (LOANS-SERVICING)."""
    key = key_of(p["id"])
    return {"domain": key if label_of(p["id"]) == "Domain" else key.split("-", 1)[0]}


def summarize(a: AskAnswer, p: dict[str, Any], name: Names) -> str:
    rules = [r for r in a.rows if r.label == "BusinessRule"]
    governed = [r for r in a.rows if r.hop == 2]
    area = domain_of(p)["domain"]
    if not rules:
        return f"No business rules are recorded for {area}."
    return (f"{plural(len(rules), 'business rule')} belong to {area}. Together they govern "
            f"{plural(len(governed), 'table or data item', 'tables and data items')}.")


TEMPLATE = Template(
    intent="rules_for_domain", title="Business rules of an area",
    params=(Param("id", "entity", "Business area or program group", labels=("Domain", "Module")),
            Param("limit", "int", "At most", default=140, lo=10, hi=140)),
    examples=("What are the business rules in Loans?", "List the rules for PAYMENTS."),
    describe=lambda p, name: (f"List the business rules of the {domain_of(p)['domain']} area as "
                              f"plain sentences, with the tables and data items each one "
                              f"governs."),
    cypher=lambda p: CYPHER, summarize=summarize, anchor="id", bind=domain_of)
