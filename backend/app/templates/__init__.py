"""The vetted templates, by intent (BUILD_PLAN 10.2). Adding one = a new file + a line here."""

from app.templates import (
    depends_on,
    field_impact,
    field_usage,
    high_risk,
    jobs_running,
    orphans,
    path_between,
    programs_in_module,
    rules_for_domain,
    rules_for_table,
    table_writers,
    who_calls,
)
from app.templates.base import Template

TEMPLATES: dict[str, Template] = {t.intent: t for t in (
    field_impact.FIELD, field_impact.CHANGE, who_calls.TEMPLATE, depends_on.TEMPLATE,
    field_usage.TEMPLATE, rules_for_table.TEMPLATE, rules_for_domain.TEMPLATE,
    programs_in_module.TEMPLATE, path_between.TEMPLATE, table_writers.TEMPLATE,
    orphans.TEMPLATE, high_risk.TEMPLATE, jobs_running.TEMPLATE)}

__all__ = ["TEMPLATES", "Template"]
