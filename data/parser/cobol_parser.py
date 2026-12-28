"""Static COBOL / Copybook / JCL / CSD / DDL parser emitting LegacyLens CSVs.

Usage:
    python -m parser.cobol_parser --input data/raw/carddemo --out data/seed_carddemo

Emits all 13 nodes_<Label>.csv and all 15 rels_<TYPE>.csv files matching the exact
headers in data/seed/ and the type expectations of data/loader/load.py (no edits to
load.py, Cypher scripts, backend, or frontend required).
"""

from __future__ import annotations

import argparse
import csv
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from generator.graph import LIST_SEP, Graph, uid

# Exact headers matching data/seed/ plus CardDemo polish fields:
# - System: source ("carddemo")
# - Field/Column: sensitive ("true" or blank)
# - Field: redefines, shadowOf, source_file, startLine
# - Copybook: source_file
# - Program: source_file, startLine, endLine
# - Paragraph: source_file
# - BusinessRule: snippet, source_file, startLine, endLine
NODE_HEADERS: dict[str, list[str]] = {
    "BusinessRule": [
        "uid", "name", "domain", "text", "snippet", "source_file", "startLine", "endLine",
    ],
    "Column": ["uid", "name", "table", "type", "sensitive"],
    "Copybook": ["uid", "name", "domain", "file", "source_file"],
    "Domain": ["uid", "name", "description"],
    "Field": [
        "uid", "name", "copybook", "kind", "length", "level", "pic", "sensitive",
        "redefines", "shadowOf", "source_file", "startLine",
    ],
    "Job": ["uid", "name", "member", "schedule"],
    "Module": ["uid", "name", "description", "domain"],
    "Paragraph": ["uid", "name", "endLine", "program", "startLine", "source_file"],
    "Program": [
        "uid", "name", "domain", "file", "loc", "module", "summary", "type",
        "source_file", "startLine", "endLine",
    ],
    "System": ["uid", "name", "description", "source"],
    "Table": ["uid", "name", "domain", "schema"],
    "Transaction": ["uid", "name", "description"],
    "Unknown": ["uid", "name", "candidates", "hint", "kind", "reason"],
}

REL_HEADERS: dict[str, list[str]] = {
    "CALLS": ["from_uid", "to_uid", "confidence", "evidence", "reason", "paragraph"],
    "CONTAINS": ["from_uid", "to_uid", "confidence", "evidence", "reason"],
    "DEFINES": ["from_uid", "to_uid", "confidence", "evidence", "reason"],
    "GOVERNS": ["from_uid", "to_uid", "confidence", "evidence", "reason"],
    "HAS_COLUMN": ["from_uid", "to_uid", "confidence", "evidence", "reason"],
    "HAS_DOMAIN": ["from_uid", "to_uid", "confidence", "evidence", "reason"],
    "HAS_MODULE": ["from_uid", "to_uid", "confidence", "evidence", "reason"],
    "IMPLEMENTED_IN": ["from_uid", "to_uid", "confidence", "evidence", "reason"],
    "INCLUDES": ["from_uid", "to_uid", "confidence", "evidence", "reason"],
    "INVOKES": ["from_uid", "to_uid", "confidence", "evidence", "reason"],
    "MAPS_TO": ["from_uid", "to_uid", "confidence", "evidence", "reason"],
    "READS": ["from_uid", "to_uid", "confidence", "evidence", "reason", "paragraph"],
    "RUNS": ["from_uid", "to_uid", "confidence", "evidence", "reason", "step"],
    "USES_FIELD": ["from_uid", "to_uid", "confidence", "evidence", "reason", "mode"],
    "WRITES": ["from_uid", "to_uid", "confidence", "evidence", "reason", "paragraph"],
}

# Domain/Module classification by program/copybook prefix (CardDemo + core banking).
# Keys must match backend graphio._ID: ^[A-Za-z]+:[A-Za-z0-9_.\-]{1,120}$
PREFIX_DOMAIN: list[tuple[str, str, str]] = [
    ("COACT", "ACCOUNTS", "ACCOUNTS-ONLINE"),
    ("CBACT", "ACCOUNTS", "ACCOUNTS-BATCH"),
    ("CBCUS", "ACCOUNTS", "CUSTOMERS-BATCH"),
    ("COACCT", "ACCOUNTS", "ACCOUNTS-MQ"),
    ("CVACT", "ACCOUNTS", "ACCOUNTS-CORE"),
    ("CVCUS", "ACCOUNTS", "CUSTOMERS-CORE"),
    ("COCRD", "CARDS", "CARDS-ONLINE"),
    ("CVCRD", "CARDS", "CARDS-CORE"),
    ("COPAU", "AUTHORIZATION", "AUTH-ONLINE"),
    ("CBPAU", "AUTHORIZATION", "AUTH-BATCH"),
    ("PAU", "AUTHORIZATION", "AUTH-CORE"),
    ("DBUNLD", "AUTHORIZATION", "AUTH-IMS"),
    ("AUTH", "AUTHORIZATION", "AUTH-CORE"),
    ("COTRT", "TRANSACTIONS", "TXN-TYPES"),
    ("COBTUP", "TRANSACTIONS", "TXN-TYPES"),
    ("COTRN", "TRANSACTIONS", "TXN-ONLINE"),
    ("CVTRA", "TRANSACTIONS", "TXN-CORE"),
    ("TRNTY", "TRANSACTIONS", "TXN-TYPES"),
    ("CBTRN", "BILLING", "BILLING-BATCH"),
    ("COBIL", "BILLING", "BILLING-ONLINE"),
    ("CBSTM", "BILLING", "STATEMENTS"),
    ("CBEXP", "BILLING", "DATA-EXCHANGE"),
    ("CBIMP", "BILLING", "DATA-EXCHANGE"),
    ("CORPT", "REPORTING", "REPORTS"),
    ("COSGN", "SECURITY", "SIGNON"),
    ("COMEN", "SECURITY", "MENUS"),
    ("COADM", "SECURITY", "ADMIN"),
    ("COUSR", "SECURITY", "USER-MGMT"),
    ("CSUSR", "SECURITY", "USER-CORE"),
    ("COBSW", "COMMON", "UTILITIES"),
    ("CODAT", "COMMON", "UTILITIES"),
    ("CSUTL", "COMMON", "UTILITIES"),
    ("COCOM", "COMMON", "SHARED-COPY"),
    ("CSDAT", "COMMON", "SHARED-COPY"),
    ("CSMSG", "COMMON", "SHARED-COPY"),
    ("CSSET", "COMMON", "SHARED-COPY"),
    ("CSSTR", "COMMON", "SHARED-COPY"),
    ("CSLKP", "COMMON", "SHARED-COPY"),
]

DOMAIN_DESCRIPTIONS = {
    "ACCOUNTS": "Customer and account master maintenance, inquiry, and batch processing.",
    "CARDS": "Credit and debit card listing, detail lookup, and updates.",
    "AUTHORIZATION": "Real-time card authorization, fraud checks, and IMS/DB2 history.",
    "TRANSACTIONS": "Online transaction entry, history, and transaction type maintenance.",
    "BILLING": "Overnight batch posting, bill payment, statements, and export/import.",
    "REPORTING": "Operational transaction and account reporting.",
    "SECURITY": "Sign-on, navigation menus, administration, and user management.",
    "COMMON": "Shared utilities, date routines, commareas, and external library stubs.",
}

# Sensitive banking field/column patterns for D-077 approval tier badges.
RE_SENSITIVE = re.compile(
    r"(?:ACCT[_-]?(?:ID|NO|NUM)|ACCOUNT[_-]?(?:ID|NO|NUM)|"
    r"CUST[_-]?(?:ID|NO|NUM)|CARD[_-]?NUM|CVV|SSN|TAX[_-]?ID|FICO|"
    r"BAL(?:ANCE)?|CURR[_-]?BAL|CRED(?:IT)?[_-]?LIM|CASH[_-]?LIM|"
    r"(?:FIRST|LAST|MIDDLE|FULL|CUST|EMBOSSED)[_-]?NAME|"
    r"ADDR(?:ESS)?|STREET|ZIP|CITY|STATE|"
    r"EMAIL|E[_-]?MAIL|PHONE|MOBILE|TEL(?:EPHONE)?|"
    r"DOB|BIRTH|PASS(?:WORD)?|SECRET|PIN\b|ROUTING|IBAN|AMT\b|AMOUNT)",
    re.IGNORECASE,
)

# Regexes
RE_PROG_ID = re.compile(r"\bPROGRAM-ID\.\s*([A-Z0-9-]+)", re.IGNORECASE)
RE_PROC_DIV = re.compile(r"\bPROCEDURE\s+DIVISION\b", re.IGNORECASE)
RE_PARA_HDR = re.compile(r"^([A-Z0-9][A-Z0-9-]{1,39})(?:\s+SECTION)?\s*\.\s*$", re.IGNORECASE)
RE_COPY_STMT = re.compile(
    r"\bCOPY\s+([A-Z0-9-]+)(?:\s+REPLACING\b(.*?))?\.",
    re.IGNORECASE | re.DOTALL,
)
RE_REPLACING_PAIR = re.compile(r"==\s*(.*?)\s*==\s+BY\s+==\s*(.*?)\s*==", re.IGNORECASE | re.S)
RE_CALL_LIT = re.compile(r"\bCALL\s+['\"]([A-Z0-9-]+)['\"]", re.IGNORECASE)
RE_CALL_VAR = re.compile(r"\bCALL\s+([A-Z][A-Z0-9-]+)", re.IGNORECASE)
RE_EXEC_CICS = re.compile(r"\bEXEC\s+CICS\b(.*?)\bEND-EXEC\b", re.IGNORECASE | re.DOTALL)
RE_EXEC_SQL = re.compile(r"\bEXEC\s+SQL\b(.*?)\bEND-EXEC\b", re.IGNORECASE | re.DOTALL)
RE_CICS_LINK_XCTL = re.compile(r"\b(LINK|XCTL)\b", re.IGNORECASE)
RE_CICS_PROG_LIT = re.compile(r"\bPROGRAM\s*\(\s*['\"]([A-Z0-9-]+)['\"]\s*\)", re.IGNORECASE)
RE_CICS_PROG_VAR = re.compile(r"\bPROGRAM\s*\(\s*([A-Z][A-Z0-9-]+)\s*\)", re.IGNORECASE)
RE_CICS_FILE_OP = re.compile(r"\b(READNEXT|READPREV|STARTBR|READ|WRITE|REWRITE|DELETE)\b", re.I)
RE_CICS_FILE_LIT = re.compile(r"\b(?:FILE|DATASET)\s*\(\s*['\"]([A-Z0-9-]+)['\"]\s*\)", re.I)
RE_CICS_FILE_VAR = re.compile(r"\b(?:FILE|DATASET)\s*\(\s*([A-Z][A-Z0-9-]+)\s*\)", re.I)
RE_DATA_ITEM = re.compile(r"^\s*(01|02|05|10|15|77)\s+([A-Z0-9-]+)\b(.*)", re.IGNORECASE)
RE_REDEFINES = re.compile(r"\bREDEFINES\s+([A-Z0-9-]+)", re.IGNORECASE)
RE_PIC = re.compile(r"\bPIC(?:TURE)?\s+(?:IS\s+)?([A-Z0-9()V+\-.,$]+)", re.IGNORECASE)
RE_USAGE = re.compile(r"\b(COMP-3|COMP-1|COMP-2|COMP-4|COMP-5|COMP|BINARY|PACKED-DECIMAL)\b", re.I)
RE_VALUE_LIT = re.compile(r"\bVALUE\s+(?:IS\s+)?['\"]([A-Z0-9-]+)['\"]", re.IGNORECASE)
RE_MOVE_LIT_TO = re.compile(r"\bMOVE\s+['\"]([A-Z0-9-]+)['\"]\s+TO\s+([A-Z][A-Z0-9-]+)", re.I)
RE_MOVE_VAR_TO = re.compile(r"\bMOVE\s+([A-Z][A-Z0-9-]+)\s+TO\s+([A-Z][A-Z0-9-]+)", re.I)
RE_88 = re.compile(r"^\s*88\s+([A-Z0-9-]+)\s+VALUE(?:S)?\s+(.+?)\.", re.IGNORECASE)
RE_EVAL_IF = re.compile(r"^\s*(EVALUATE|IF)\b", re.IGNORECASE)
RE_END_EVAL_IF = re.compile(r"^\s*(END-EVALUATE|END-IF)\b", re.IGNORECASE)
RE_SQL_SELECT = re.compile(r"\bSELECT\s+(.*?)\s+FROM\s+([A-Z0-9_.]+)", re.IGNORECASE | re.DOTALL)
RE_SQL_FROM = re.compile(r"\bFROM\s+([A-Z0-9_.]+)", re.IGNORECASE)
RE_SQL_WRITE = re.compile(
    r"\b(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+([A-Z0-9_.]+)", re.IGNORECASE
)
RE_SQL_INSERT_COLS = re.compile(r"\bINSERT\s+INTO\s+[A-Z0-9_.]+\s*\((.*?)\)", re.I | re.S)
RE_SQL_UPDATE_SET = re.compile(
    r"\bUPDATE\s+([A-Z0-9_.]+)\s+SET\s+(.*?)(?:\bWHERE\b|$)", re.I | re.S
)
RE_FD = re.compile(r"^\s*FD\s+([A-Z0-9-]+)", re.IGNORECASE)
RE_ASSIGN = re.compile(r"\bSELECT\s+([A-Z0-9-]+)\s+ASSIGN\s+(?:TO\s+)?([A-Z0-9-]+)", re.IGNORECASE)
RE_JCL_JOB = re.compile(r"^//([A-Z0-9@#$]{1,8})\s+JOB\b", re.IGNORECASE)
RE_JCL_EXEC = re.compile(r"^//([A-Z0-9@#$]{1,8})\s+EXEC\s+PGM=([A-Z0-9@#$]+)", re.IGNORECASE)
RE_DDL_CREATE = re.compile(
    r"CREATE\s+TABLE\s+(?:([A-Z0-9_]+)\.)?([A-Z0-9_]+)\s*\((.*?)\)\s*;",
    re.IGNORECASE | re.DOTALL,
)
RE_DDL_COL = re.compile(
    r"^\s*([A-Z][A-Z0-9_]+)\s+([A-Z]+(?:\s*\(\s*\d+(?:\s*,\s*\d+)?\s*\))?)",
    re.IGNORECASE,
)
RE_CSD_BLOCK = re.compile(
    r"DEFINE\s+TRANSACTION\s*\(\s*([A-Z0-9]+)\s*\)(.*?)(?=DEFINE\s+|\Z)",
    re.IGNORECASE | re.DOTALL,
)
RE_CSD_PROG = re.compile(r"\bPROGRAM\s*\(\s*([A-Z0-9]+)\s*\)", re.IGNORECASE)
RE_CSD_DESC = re.compile(r"\bDESCRIPTION\s*\(\s*([^)]+)\s*\)", re.IGNORECASE)
RE_WRITE_STMT = re.compile(
    r"\b(?:MOVE|INTO|COMPUTE|SET|ADD|SUBTRACT|MULTIPLY|DIVIDE|READ|ACCEPT|INITIALIZE)\b",
    re.IGNORECASE,
)

COBOL_KEYWORDS = {
    "END-IF", "END-EVALUATE", "END-PERFORM", "END-READ", "END-WRITE",
    "END-EXEC", "END-CALL", "END-SEARCH", "END-STRING", "END-UNSTRING",
    "EXIT", "GOBACK", "STOP", "CONTINUE", "ELSE", "WHEN", "NEXT", "SENTENCE",
    "THRU", "THROUGH", "PERFORM", "SECTION", "DIVISION", "SPACES", "SPACE",
    "ZEROS", "ZEROES", "ZERO", "LOW-VALUES", "HIGH-VALUES", "TRUE", "FALSE",
}
SQL_KEYWORDS = {"DISTINCT", "NULL", "NOT", "AND", "OR", "COUNT", "SUM", "MAX", "MIN", "AS", "SET"}
DDL_SKIP = {"PRIMARY", "FOREIGN", "UNIQUE", "CONSTRAINT", "CHECK", "KEY", "INDEX", "CREATE"}


def _slug(text: str, max_len: int = 100) -> str:
    return re.sub(r"[^A-Za-z0-9_.\-]", "-", text.strip()).strip("-")[:max_len] or "CORE"


def _clean_cobol_line(raw: str) -> str:
    """Strip fixed-format sequence numbers (cols 1-6), comment col 7, and cols 73-80."""
    if not raw:
        return ""
    if len(raw) >= 7 and raw[6] in ("*", "/"):
        return ""
    if len(raw) > 6 and (raw[:6].isdigit() or raw[:6].isspace()):
        return raw[7:72] if len(raw) > 72 else raw[7:]
    if raw.lstrip().startswith("*"):
        return ""
    return raw


def _pic_info(pic: str, usage: str = "") -> tuple[int, str]:
    """Return (byte/char length, short kind) for a COBOL PIC clause."""
    up = pic.upper()
    digits = 0
    for m in re.finditer(r"([X9AZB])\((\d+)\)|([X9AZB])", up):
        digits += int(m.group(2)) if m.group(2) else 1
    digits = max(digits, 1)
    u = usage.upper()
    if "COMP-3" in u or "PACKED" in u:
        return (digits // 2) + 1, "comp-3"
    if "COMP" in u or "BINARY" in u:
        if digits <= 4:
            return 2, "comp"
        return (4 if digits <= 9 else 8), "comp"
    if up.startswith("S9"):
        return digits, "s9"
    if "9" in up and "X" not in up:
        return digits, "9"
    return digits, "x"


def _is_sensitive(name: str) -> bool:
    return bool(RE_SENSITIVE.search(name))


def _classify(name: str, rel_path: Path) -> tuple[str, str]:
    upper = name.upper()
    for prefix, domain, module in PREFIX_DOMAIN:
        if upper.startswith(prefix):
            return domain, module
    rel_s = str(rel_path).lower()
    if "authorization" in rel_s:
        return "AUTHORIZATION", "AUTH-CORE"
    if "transaction-type" in rel_s:
        return "TRANSACTIONS", "TXN-TYPES"
    if "vsam-mq" in rel_s:
        return "ACCOUNTS", "ACCOUNTS-MQ"
    return "COMMON", "UTILITIES"


def _extract_summary(lines: list[str], prog_name: str, ptype: str, rel: Path) -> str:
    """Pull a concise description from leading COBOL comment header lines."""
    comments: list[str] = []
    for raw in lines[:60]:
        if len(raw) >= 7 and raw[6] == "*":
            txt = raw[7:72].strip(" *-=:")
            low = txt.lower()
            if (
                len(txt) > 12
                and "copyright" not in low
                and "apache" not in low
                and "licensed" not in low
                and "amazon" not in low
                and "program" not in low
                and "function" not in low
                and "http" not in low
            ):
                comments.append(txt)
            if len(comments) >= 2:
                break
    if comments:
        return " ".join(comments)[:260]
    return f"COBOL {ptype} program {prog_name} ({rel.as_posix()})."


def _line_of_offset(text: str, offset: int) -> int:
    return text.count("\n", 0, offset) + 1


def _strip_comments_keep_lines(lines: list[str]) -> str:
    """Join comment-stripped COBOL lines while preserving line count 1:1."""
    return "\n".join(_clean_cobol_line(ln) for ln in lines)


def _find_para_ranges(prog_name: str, lines: list[str]) -> list[tuple[str, int, int]]:
    in_proc = False
    raw_paras: list[tuple[str, int]] = []
    seen: set[str] = set()
    for idx, raw in enumerate(lines, 1):
        line = _clean_cobol_line(raw)
        if not line.strip():
            continue
        if not in_proc:
            if RE_PROC_DIV.search(line):
                in_proc = True
            continue
        leading = len(line) - len(line.lstrip())
        if leading >= 4:
            continue
        m = RE_PARA_HDR.match(line.strip())
        if m:
            pname = _slug(m.group(1).upper())
            if pname not in COBOL_KEYWORDS and pname not in seen:
                seen.add(pname)
                raw_paras.append((pname, idx))
    if not raw_paras:
        start = next(
            (i for i, r in enumerate(lines, 1) if RE_PROC_DIV.search(_clean_cobol_line(r))), 1
        )
        raw_paras = [("0000-MAIN", start)]
    ranges: list[tuple[str, int, int]] = []
    for i, (pname, start) in enumerate(raw_paras):
        end = raw_paras[i + 1][1] - 1 if i + 1 < len(raw_paras) else len(lines)
        ranges.append((pname, start, max(start, end)))
    return ranges


def _collect_data_clauses(lines: list[str]) -> list[tuple[int, str, str, str]]:
    """Collect multi-line data-item definitions before PROCEDURE DIVISION.

    Returns (start_line, level, name, full_clause_text) tuples so multi-line
    REDEFINES, PIC, and VALUE clauses are parsed accurately.
    """
    items: list[tuple[int, str, str, str]] = []
    i = 0
    while i < len(lines):
        line = _clean_cobol_line(lines[i])
        if RE_PROC_DIV.search(line):
            break
        m = RE_DATA_ITEM.match(line)
        if not m:
            i += 1
            continue
        start_ln = i + 1
        level, name, rest = m.group(1), m.group(2).upper(), m.group(3)
        parts = [rest]
        j = i + 1
        while "." not in rest and j < len(lines):
            nxt = _clean_cobol_line(lines[j])
            if not nxt.strip():
                j += 1
                continue
            if (
                RE_PROC_DIV.search(nxt)
                or RE_DATA_ITEM.match(nxt)
                or RE_88.match(nxt)
            ):
                break
            parts.append(nxt.strip())
            rest = nxt
            j += 1
        items.append((start_ln, level, name, " ".join(parts)))
        i = j
    return items


@dataclass
class ParseState:
    g: Graph = field(default_factory=Graph)
    system_uid: str = ""
    domains: set[str] = field(default_factory=set)
    modules: set[str] = field(default_factory=set)
    real_programs: set[str] = field(default_factory=set)
    fields: dict[str, str] = field(default_factory=dict)  # raw name -> primary field_uid
    fields_by_cb: dict[str, dict[str, str]] = field(default_factory=dict)  # cb -> {raw -> uid}
    field_sensitive: set[str] = field(default_factory=set)
    redefines_fields: set[str] = field(default_factory=set)
    global_values: dict[str, set[str]] = field(default_factory=dict)
    tables: set[str] = field(default_factory=set)
    columns: set[str] = field(default_factory=set)
    rule_seq: int = 0
    unknown_seq: int = 0
    shadow_count: int = 0
    redefines_count: int = 0
    copy_replacing_count: int = 0

    def ensure_hierarchy(self, domain: str, module: str) -> str:
        d = _slug(domain.upper())
        m = _slug(module.upper())
        if d not in self.domains:
            d_uid = self.g.add_node(
                "Domain", d, d,
                description=DOMAIN_DESCRIPTIONS.get(d, f"{d} business domain."),
            )
            self.g.add_rel("HAS_DOMAIN", self.system_uid, d_uid, evidence="catalog/carddemo")
            self.domains.add(d)
        if m not in self.modules:
            m_uid = self.g.add_node(
                "Module", m, m, domain=d,
                description=f"{m.replace('-', ' ').lower()} module",
            )
            self.g.add_rel("HAS_MODULE", uid("Domain", d), m_uid, evidence="catalog/carddemo")
            self.modules.add(m)
        return uid("Module", m)

    def ensure_table(self, raw_name: str, domain: str, schema: str = "CARDDEMO") -> str:
        cleaned = raw_name.strip().upper().strip("'\"")
        if "." in cleaned:
            schema, cleaned = cleaned.split(".", 1)
        t_name = _slug(cleaned)
        t_uid = uid("Table", t_name)
        if t_name not in self.tables:
            self.g.add_node("Table", t_name, t_name, domain=domain, schema=_slug(schema))
            self.tables.add(t_name)
        return t_uid

    def ensure_column(
        self, table_name: str, col_name: str, col_type: str, evidence: str
    ) -> str:
        t_name = _slug(table_name.upper().split(".")[-1])
        c_name = col_name.strip().lower()
        c_slug = _slug(c_name)
        key = f"{t_name}.{c_slug}"
        c_uid = uid("Column", key)
        if key not in self.columns:
            props: dict[str, Any] = {"table": t_name, "type": col_type.upper()}
            if _is_sensitive(c_name):
                props["sensitive"] = "true"
            self.g.add_node("Column", key, c_slug, **props)
            self.g.add_rel("HAS_COLUMN", uid("Table", t_name), c_uid, evidence=evidence)
            self.columns.add(key)
        return c_uid

    def ensure_copybook(self, cb_name: str, domain: str, file_str: str) -> str:
        name = _slug(cb_name.upper())
        cb_uid = uid("Copybook", name)
        if not self.g.has_node(cb_uid):
            self.g.add_node(
                "Copybook", name, name, domain=domain, file=file_str, source_file=file_str
            )
        return cb_uid

    def add_field(
        self, raw_name: str, owner_cb: str, owner_uid: str, level: str, rest: str,
        source_file: str, start_line: int, evidence: str,
    ) -> tuple[str, str]:
        """Add a Field node, creating a scoped shadow node on duplicate names across copybooks."""
        fname = _slug(raw_name.upper(), max_len=60)
        cb_map = self.fields_by_cb.setdefault(owner_cb, {})
        if fname in cb_map:
            return cb_map[fname], fname

        pm = RE_PIC.search(rest)
        um = RE_USAGE.search(rest)
        rm = RE_REDEFINES.search(rest)
        if pm:
            raw_pic = pm.group(1).upper().rstrip(".")
            length, kind = _pic_info(raw_pic, um.group(1) if um else "")
            pic_str = f"PIC {raw_pic}" + (f" {um.group(1).upper()}" if um else "")
        else:
            length, kind, pic_str = 0, "group", "GROUP"

        redef_target = _slug(rm.group(1).upper(), max_len=60) if rm else ""

        # If this raw field name already exists under another copybook, emit a uniquely
        # keyed shadow Field node instead of dropping/overwriting it.
        if fname in self.fields:
            node_key = _slug(f"{owner_cb}__{fname}", max_len=100)
            is_shadow = True
            self.shadow_count += 1
        else:
            node_key = fname
            is_shadow = False

        f_uid = uid("Field", node_key)
        if not self.g.has_node(f_uid):
            f_props: dict[str, Any] = {
                "copybook": owner_cb, "kind": kind, "length": length,
                "level": level, "pic": pic_str,
                "source_file": source_file, "startLine": start_line,
            }
            if _is_sensitive(fname):
                f_props["sensitive"] = "true"
                self.field_sensitive.add(f_uid)
            if redef_target:
                f_props["redefines"] = redef_target
                self.redefines_fields.add(f_uid)
                self.redefines_count += 1
            if is_shadow:
                f_props["shadowOf"] = fname
            self.g.add_node("Field", node_key, node_key, **f_props)

        if not is_shadow:
            self.fields[fname] = f_uid
        cb_map[fname] = f_uid
        self.g.add_rel("DEFINES", owner_uid, f_uid, evidence=evidence)
        return f_uid, node_key

    def ensure_stub_program(
        self, name: str, domain: str, module: str, ptype: str, ev: str
    ) -> str:
        p_name = _slug(name.upper())
        p_uid = uid("Program", p_name)
        if not self.g.has_node(p_uid):
            mod_uid = self.ensure_hierarchy(domain, module)
            self.g.add_node(
                "Program", p_name, p_name,
                domain=domain, file=f"{p_name}.cbl", loc=0, module=module,
                summary=f"External or library routine {p_name}; no source in repository.",
                type=ptype,
            )
            self.g.add_rel("CONTAINS", mod_uid, p_uid, evidence=ev)
        return p_uid

    def add_unknown_call(
        self, src_prog: str, hint: str, reason: str, candidates: list[str],
        evidence: str, paragraph: str,
    ) -> None:
        self.unknown_seq += 1
        key = f"U{self.unknown_seq:03d}"
        valid_cands = sorted({c.upper() for c in candidates if self.g.has_node(uid("Program", c))})
        u_uid = self.g.add_node(
            "Unknown", key, hint,
            candidates=valid_cands, hint=hint, kind="dynamic_call", reason=reason,
        )
        self.g.add_rel(
            "CALLS", src_prog, u_uid, confidence="unresolved",
            evidence=evidence, reason=reason, paragraph=paragraph,
        )

    def add_rule(
        self, text: str, domain: str, target_uid: str, evidence: str,
        source_file: str, start_line: int, end_line: int, snippet: str = "",
    ) -> None:
        self.rule_seq += 1
        rid = f"BR-{self.rule_seq:04d}"
        props: dict[str, Any] = {
            "domain": domain, "text": text[:280],
            "source_file": source_file,
            "startLine": start_line,
            "endLine": max(start_line, end_line),
        }
        if snippet:
            props["snippet"] = snippet[:400]
        r_uid = self.g.add_node("BusinessRule", rid, rid, **props)
        if target_uid.startswith(("Paragraph:", "Program:")):
            self.g.add_rel("IMPLEMENTED_IN", r_uid, target_uid, evidence=evidence)
        else:
            self.g.add_rel("GOVERNS", r_uid, target_uid, evidence=evidence)


def _parse_ddl(state: ParseState, path: Path, root: Path) -> None:
    text = path.read_text(encoding="utf-8", errors="replace")
    for m in RE_DDL_CREATE.finditer(text):
        schema = (m.group(1) or "CARDDEMO").upper()
        tbl = m.group(2).upper()
        body = m.group(3)
        domain, _ = _classify(tbl, path.relative_to(root))
        state.ensure_table(tbl, domain, schema=schema)
        base_line = _line_of_offset(text, m.start(3))
        for offset, ln in enumerate(body.splitlines()):
            cm = RE_DDL_COL.match(ln)
            if not cm:
                continue
            col, ctype = cm.group(1).upper(), re.sub(r"\s+", "", cm.group(2).upper())
            if col in DDL_SKIP:
                continue
            state.ensure_column(tbl, col, ctype, evidence=f"{path.name}:{base_line + offset}")


def _parse_copybook(state: ParseState, path: Path, root: Path) -> None:
    cb_name = _slug(path.stem.upper())
    rel = path.relative_to(root)
    rel_posix = rel.as_posix()
    domain, _ = _classify(cb_name, rel)
    cb_uid = state.ensure_copybook(cb_name, domain, rel_posix)

    lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
    # First register multi-line data items (with REDEFINES / PIC / VALUE)
    clause_lines: dict[int, tuple[str, str, str]] = {}
    for start_ln, level, name, rest in _collect_data_clauses(lines):
        clause_lines[start_ln] = (level, name, rest)

    last_field_uid: str | None = None
    last_field_name: str = ""
    for idx, raw in enumerate(lines, 1):
        line = _clean_cobol_line(raw)
        if not line.strip():
            continue
        m88 = RE_88.match(line)
        if m88 and last_field_uid:
            cond, val = m88.group(1).upper(), re.sub(r"\s+", " ", m88.group(2)).strip()
            state.add_rule(
                f"{last_field_name} condition {cond} when {val}",
                domain, last_field_uid,
                evidence=f"{path.name}:{idx}",
                source_file=rel_posix, start_line=idx, end_line=idx,
                snippet=line.strip(),
            )
            continue
        item = clause_lines.get(idx)
        if not item:
            continue
        level, raw_name, rest = item
        if raw_name == "FILLER":
            continue
        vm = RE_VALUE_LIT.search(rest)
        if vm:
            state.global_values.setdefault(raw_name, set()).add(vm.group(1).upper())
        f_uid, display_name = state.add_field(
            raw_name, cb_name, cb_uid, level, rest,
            source_file=rel_posix, start_line=idx, evidence=f"{path.name}:{idx}",
        )
        last_field_uid = f_uid
        last_field_name = display_name


def _register_program(
    state: ParseState, path: Path, root: Path
) -> tuple[str, list[str], str] | None:
    text = path.read_text(encoding="utf-8", errors="replace")
    lines = text.splitlines()
    rel = path.relative_to(root)
    rel_posix = rel.as_posix()
    prog_name = _slug(path.stem.upper())
    for raw in lines[:80]:
        m = RE_PROG_ID.search(_clean_cobol_line(raw))
        if m:
            prog_name = _slug(m.group(1).upper())
            break
    p_uid = uid("Program", prog_name)
    if state.g.has_node(p_uid):
        return None
    domain, module = _classify(prog_name, rel)
    mod_uid = state.ensure_hierarchy(domain, module)
    ptype = "online" if "EXEC CICS" in text.upper() else "batch"
    summary = _extract_summary(lines, prog_name, ptype, rel)
    state.g.add_node(
        "Program", prog_name, prog_name,
        domain=domain, file=rel_posix, loc=len(lines),
        module=module, summary=summary, type=ptype,
        source_file=rel_posix, startLine=1, endLine=max(1, len(lines)),
    )
    state.g.add_rel("CONTAINS", mod_uid, p_uid, evidence=rel_posix)
    state.real_programs.add(prog_name)
    return prog_name, lines, domain


def _resolve_field_for_prog(
    state: ParseState, tok: str, included_cbs: list[str]
) -> str | None:
    """Prefer a Field owned by a copybook this program actually INCLUDEs."""
    for cb in included_cbs:
        hit = state.fields_by_cb.get(cb, {}).get(tok)
        if hit:
            return hit
    return state.fields.get(tok)


def _expand_var_values(
    seed_lits: dict[str, set[str]], var_moves: list[tuple[str, str]]
) -> dict[str, set[str]]:
    """Propagate MOVE <varA> TO <varB> assignments to resolve dynamic call targets."""
    vals: dict[str, set[str]] = {k: set(v) for k, v in seed_lits.items()}
    for _ in range(3):
        changed = False
        for src, dst in var_moves:
            if src in vals:
                before = len(vals.get(dst, set()))
                vals.setdefault(dst, set()).update(vals[src])
                if len(vals[dst]) > before:
                    changed = True
        if not changed:
            break
    return vals


def _parse_program_body(
    state: ParseState, prog_name: str, path: Path, root: Path, lines: list[str], domain: str
) -> None:
    p_uid = uid("Program", prog_name)
    module = state.g.node(p_uid)["module"]
    rel_posix = path.relative_to(root).as_posix()
    clean_text = _strip_comments_keep_lines(lines)

    # Paragraphs (Area A headers)
    para_ranges = _find_para_ranges(prog_name, lines)
    para_uids: list[tuple[str, int, int, str]] = []
    for pname, start, end in para_ranges:
        para_uid = state.g.add_node(
            "Paragraph", f"{prog_name}.{pname}", pname,
            endLine=end, program=prog_name, startLine=start, source_file=rel_posix,
        )
        state.g.add_rel("CONTAINS", p_uid, para_uid, evidence=f"{path.name}:{start}")
        para_uids.append((pname, start, end, para_uid))

    def para_at(line_no: int) -> tuple[str, str]:
        for pname, start, end, puid in para_uids:
            if start <= line_no <= end:
                return pname, puid
        return para_uids[0][0], para_uids[0][3]

    # Multi-line WORKING-STORAGE VALUE & REDEFINES collection
    seed_lits: dict[str, set[str]] = {k: set(v) for k, v in state.global_values.items()}
    local_lits: dict[str, set[str]] = {}
    var_moves: list[tuple[str, str]] = []
    for _start_ln, _level, raw_name, rest in _collect_data_clauses(lines):
        if raw_name == "FILLER":
            continue
        vm = RE_VALUE_LIT.search(rest)
        if vm:
            lit = vm.group(1).upper()
            seed_lits.setdefault(raw_name, set()).add(lit)
            local_lits.setdefault(raw_name, set()).add(lit)
        if RE_REDEFINES.search(rest):
            state.redefines_count += 1

    # Also collect PROCEDURE DIVISION MOVE literals and var->var copies
    in_proc = False
    for raw in lines:
        line = _clean_cobol_line(raw)
        if not line.strip():
            continue
        if not in_proc:
            if RE_PROC_DIV.search(line):
                in_proc = True
            continue
        code_no_str = re.sub(r"'[^']*'|\"[^\"]*\"", "", line)
        mm = RE_MOVE_LIT_TO.search(line)
        if mm:
            lit, var = mm.group(1).upper(), mm.group(2).upper()
            local_lits.setdefault(var, set()).add(lit)
            seed_lits.setdefault(var, set()).add(lit)
        else:
            mv = RE_MOVE_VAR_TO.search(code_no_str)
            if mv:
                src, dst = mv.group(1).upper(), mv.group(2).upper()
                if src not in COBOL_KEYWORDS and dst not in COBOL_KEYWORDS:
                    var_moves.append((src, dst))

    var_values = _expand_var_values(seed_lits, var_moves)
    local_values = _expand_var_values(local_lits, var_moves)

    # Multi-line COPY / COPY ... REPLACING statements
    included_cbs: list[str] = []
    for cm in RE_COPY_STMT.finditer(clean_text):
        cb = _slug(cm.group(1).upper())
        repl_raw = cm.group(2) or ""
        line_no = _line_of_offset(clean_text, cm.start())
        pname, ctx_uid = para_at(line_no)
        ev = f"{path.name}:{line_no}"
        cb_uid = state.ensure_copybook(cb, domain, f"{cb}.cpy")
        if cb not in included_cbs:
            included_cbs.append(cb)
        if repl_raw:
            pairs = RE_REPLACING_PAIR.findall(repl_raw)
            summary = ", ".join(f"{a.strip()}->{b.strip()}" for a, b in pairs[:3])
            state.copy_replacing_count += 1
            state.g.add_rel(
                "INCLUDES", p_uid, cb_uid, confidence="certain",
                evidence=ev, reason=f"COPY {cb} REPLACING ({summary})",
            )
            for _, new_tok in pairs:
                cleaned_tok = _slug(new_tok.strip().upper(), max_len=60)
                f_uid = _resolve_field_for_prog(state, cleaned_tok, included_cbs)
                if f_uid:
                    state.g.add_rel(
                        "USES_FIELD", ctx_uid, f_uid, confidence="inferred",
                        evidence=ev, reason=f"via COPY {cb} REPLACING", mode="read",
                    )
        else:
            state.g.add_rel("INCLUDES", p_uid, cb_uid, evidence=ev)

    # Extract up to 6 key EVALUATE / IF business logic blocks per program
    logic_count = 0
    in_proc = False
    i = 0
    while i < len(lines) and logic_count < 6:
        cleaned = _clean_cobol_line(lines[i])
        if not in_proc:
            if RE_PROC_DIV.search(cleaned):
                in_proc = True
            i += 1
            continue
        if RE_EVAL_IF.match(cleaned):
            snippet_lines = [cleaned.strip()]
            start_ln = i + 1
            j = i + 1
            while j < len(lines) and len(snippet_lines) < 8:
                nxt = _clean_cobol_line(lines[j]).strip()
                if nxt:
                    snippet_lines.append(nxt)
                if RE_END_EVAL_IF.match(nxt) or nxt.endswith("."):
                    break
                j += 1
            if len(snippet_lines) >= 2:
                end_ln = min(len(lines), j + 1)
                _, ctx_uid = para_at(start_ln)
                state.add_rule(
                    f"{prog_name} logic: {snippet_lines[0][:90]}",
                    domain, ctx_uid, evidence=f"{path.name}:{start_ln}",
                    source_file=rel_posix, start_line=start_ln, end_line=end_ln,
                    snippet="\n".join(snippet_lines),
                )
                logic_count += 1
            i = j + 1
            continue
        i += 1

    # Single-line scanning: CALL, FD, ASSIGN, USES_FIELD
    in_proc = False
    seen_dyn_vars: set[str] = set()
    for idx, raw in enumerate(lines, 1):
        line = _clean_cobol_line(raw)
        if not line.strip():
            continue
        if not in_proc and RE_PROC_DIV.search(line):
            in_proc = True
        pname, ctx_uid = para_at(idx)
        ev = f"{path.name}:{idx}"

        if in_proc:
            for cl in RE_CALL_LIT.finditer(line):
                target = _slug(cl.group(1).upper())
                if target == prog_name:
                    continue
                if target in state.real_programs:
                    t_uid = uid("Program", target)
                else:
                    t_uid = state.ensure_stub_program(
                        target, "COMMON", "EXTERNAL-LIBS", "batch", ev
                    )
                state.g.add_rel(
                    "CALLS", p_uid, t_uid, confidence="certain", evidence=ev, paragraph=pname
                )

            # Strip quoted literals before scanning for dynamic CALL variables so
            # prose inside DISPLAY '...' messages is never misread as CALL <var>.
            code_no_str = re.sub(r"'[^']*'|\"[^\"]*\"", "", line)
            if not RE_CALL_LIT.search(line) and not code_no_str.lstrip().upper().startswith(
                "DISPLAY "
            ):
                for cv in RE_CALL_VAR.finditer(code_no_str):
                    var = cv.group(1).upper()
                    if var in COBOL_KEYWORDS or var in seen_dyn_vars:
                        continue
                    seen_dyn_vars.add(var)
                    cands = sorted(local_values.get(var, set()) | var_values.get(var, set()))
                    real_cands = [c for c in cands if c in state.real_programs and c != prog_name]
                    if len(real_cands) == 1:
                        state.g.add_rel(
                            "CALLS", p_uid, uid("Program", real_cands[0]),
                            confidence="inferred", evidence=ev, paragraph=pname,
                            reason=f"Target resolved from {var} (1 known value: '{real_cands[0]}')",
                        )
                    else:
                        reason = (
                            f"{var} has {len(real_cands)} possible values"
                            if real_cands
                            else f"{var} is set dynamically at run time"
                        )
                        state.add_unknown_call(
                            p_uid, f"CALL {var}", reason, real_cands, ev, pname
                        )

            mode = "write" if RE_WRITE_STMT.search(line) else "read"
            for tok in re.findall(r"\b([A-Z][A-Z0-9-]{2,})\b", line.upper()):
                f_uid = _resolve_field_for_prog(state, tok, included_cbs)
                if f_uid:
                    if f_uid in state.redefines_fields:
                        conf, rsn = "inferred", "via REDEFINES alias"
                    else:
                        conf, rsn = "certain", ""
                    state.g.add_rel(
                        "USES_FIELD", ctx_uid, f_uid,
                        confidence=conf, evidence=ev, reason=rsn, mode=mode,
                    )

        for am in RE_ASSIGN.finditer(line):
            t_uid = state.ensure_table(am.group(2), domain, schema="VSAM")
            state.g.add_rel(
                "READS", p_uid, t_uid, confidence="inferred", evidence=ev, paragraph=pname
            )

        for fdm in RE_FD.finditer(line):
            t_uid = state.ensure_table(fdm.group(1), domain, schema="FILE")
            state.g.add_rel(
                "READS", p_uid, t_uid, confidence="inferred", evidence=ev, paragraph=pname
            )

    # Multi-line EXEC CICS blocks: LINK/XCTL + READ/WRITE/REWRITE/DELETE
    for cm in RE_EXEC_CICS.finditer(clean_text):
        block = cm.group(1)
        line_no = _line_of_offset(clean_text, cm.start())
        pname, _ = para_at(line_no)
        ev = f"{path.name}:{line_no}"

        lx = RE_CICS_LINK_XCTL.search(block)
        if lx:
            op = lx.group(1).upper()
            pl = RE_CICS_PROG_LIT.search(block)
            if pl:
                target = _slug(pl.group(1).upper())
                if target != prog_name:
                    t_uid = (
                        uid("Program", target)
                        if target in state.real_programs
                        else state.ensure_stub_program(target, domain, module, "online", ev)
                    )
                    state.g.add_rel(
                        "CALLS", p_uid, t_uid, confidence="certain", evidence=ev, paragraph=pname
                    )
            else:
                pv = RE_CICS_PROG_VAR.search(block)
                if pv:
                    var = pv.group(1).upper()
                    cands = sorted(local_values.get(var, set()))
                    real_cands = [c for c in cands if c in state.real_programs and c != prog_name]
                    if len(real_cands) == 1:
                        state.g.add_rel(
                            "CALLS", p_uid, uid("Program", real_cands[0]),
                            confidence="inferred", evidence=ev, paragraph=pname,
                            reason=(
                                f"EXEC CICS {op} PROGRAM({var}) resolved to '{real_cands[0]}'"
                            ),
                        )
                    elif f"CICS:{var}" not in seen_dyn_vars:
                        seen_dyn_vars.add(f"CICS:{var}")
                        reason = (
                            f"{var} has {len(real_cands)} possible values"
                            if real_cands
                            else f"CICS {op} target held in variable {var}"
                        )
                        state.add_unknown_call(
                            p_uid, f"EXEC CICS {op} PROGRAM({var})", reason, real_cands, ev, pname
                        )

        fo = RE_CICS_FILE_OP.search(block)
        if fo:
            op = fo.group(1).upper()
            rel_type = "WRITES" if op in ("WRITE", "REWRITE", "DELETE") else "READS"
            fl = RE_CICS_FILE_LIT.search(block)
            if fl:
                t_uid = state.ensure_table(fl.group(1), domain, schema="VSAM")
                state.g.add_rel(
                    rel_type, p_uid, t_uid, confidence="certain", evidence=ev, paragraph=pname
                )
            else:
                fv = RE_CICS_FILE_VAR.search(block)
                if fv:
                    var = fv.group(1).upper()
                    for ds in sorted(var_values.get(var, ())):
                        t_uid = state.ensure_table(ds, domain, schema="VSAM")
                        state.g.add_rel(
                            rel_type, p_uid, t_uid, confidence="inferred", evidence=ev,
                            reason=f"Resolved {var} to '{ds}'", paragraph=pname,
                        )

    # Multi-line EXEC SQL blocks: Table + Column + MAPS_TO
    for sm in RE_EXEC_SQL.finditer(clean_text):
        sql = sm.group(1)
        line_no = _line_of_offset(clean_text, sm.start())
        pname, _ = para_at(line_no)
        ev = f"{path.name}:{line_no}"

        for srm in RE_SQL_SELECT.finditer(sql):
            cols_raw = re.split(r"\bINTO\b", srm.group(1), flags=re.IGNORECASE)[0]
            tbl = srm.group(2)
            if tbl.startswith(":"):
                continue
            t_uid = state.ensure_table(tbl, domain, schema="CARDDEMO")
            state.g.add_rel(
                "READS", p_uid, t_uid, confidence="certain", evidence=ev, paragraph=pname
            )
            for col in re.findall(r"\b([A-Z][A-Z0-9_]+)\b", cols_raw.upper()):
                if col not in SQL_KEYWORDS:
                    c_uid = state.ensure_column(tbl, col, "VARCHAR", ev)
                    _link_field_to_column(state, col, c_uid, ev, included_cbs)

        for rm in RE_SQL_FROM.finditer(sql):
            tbl = rm.group(1)
            if not tbl.startswith(":"):
                t_uid = state.ensure_table(tbl, domain, schema="CARDDEMO")
                state.g.add_rel(
                    "READS", p_uid, t_uid, confidence="certain", evidence=ev, paragraph=pname
                )

        for wm in RE_SQL_WRITE.finditer(sql):
            tbl = wm.group(1)
            if not tbl.startswith(":"):
                t_uid = state.ensure_table(tbl, domain, schema="CARDDEMO")
                state.g.add_rel(
                    "WRITES", p_uid, t_uid, confidence="certain", evidence=ev, paragraph=pname
                )

        for im in RE_SQL_INSERT_COLS.finditer(sql):
            tbl_m = re.search(r"\bINSERT\s+INTO\s+([A-Z0-9_.]+)", sql, re.I)
            if tbl_m:
                for col in re.findall(r"\b([A-Z][A-Z0-9_]+)\b", im.group(1).upper()):
                    if col not in SQL_KEYWORDS:
                        c_uid = state.ensure_column(tbl_m.group(1), col, "VARCHAR", ev)
                        _link_field_to_column(state, col, c_uid, ev, included_cbs)

        for um in RE_SQL_UPDATE_SET.finditer(sql):
            tbl, assigns = um.group(1), um.group(2)
            if not tbl.startswith(":"):
                for col in re.findall(r"\b([A-Z][A-Z0-9_]+)\s*=", assigns.upper()):
                    if col not in SQL_KEYWORDS:
                        c_uid = state.ensure_column(tbl, col, "VARCHAR", ev)
                        _link_field_to_column(state, col, c_uid, ev, included_cbs)


def _link_field_to_column(
    state: ParseState, col: str, c_uid: str, ev: str, included_cbs: list[str]
) -> None:
    cob_name = col.upper().replace("_", "-")
    f_uid = _resolve_field_for_prog(state, cob_name, included_cbs)
    if f_uid:
        state.g.add_rel("MAPS_TO", f_uid, c_uid, confidence="inferred", evidence=ev)
        if f_uid in state.field_sensitive:
            state.g.node(c_uid)["sensitive"] = "true"


def _parse_jcl(state: ParseState, path: Path) -> None:
    lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
    job_name = _slug(path.stem.upper())
    job_uid: str | None = None
    for idx, line in enumerate(lines, 1):
        jm = RE_JCL_JOB.match(line)
        if jm:
            job_name = _slug(jm.group(1).upper())
            job_uid = uid("Job", job_name)
            if not state.g.has_node(job_uid):
                state.g.add_node(
                    "Job", job_name, job_name, member=path.name, schedule="Batch JCL"
                )
        em = RE_JCL_EXEC.match(line)
        if em:
            step, pgm = em.group(1).upper(), _slug(em.group(2).upper())
            if job_uid is None:
                job_uid = uid("Job", job_name)
                if not state.g.has_node(job_uid):
                    state.g.add_node(
                        "Job", job_name, job_name, member=path.name, schedule="Batch JCL"
                    )
            p_uid = uid("Program", pgm)
            if state.g.has_node(p_uid):
                state.g.add_rel(
                    "RUNS", job_uid, p_uid, evidence=f"{path.name}:{idx}", step=step
                )


def _parse_csd(state: ParseState, path: Path) -> None:
    text = path.read_text(encoding="utf-8", errors="replace")
    for m in RE_CSD_BLOCK.finditer(text):
        tx_id = _slug(m.group(1).upper())
        body = m.group(2)
        pm = RE_CSD_PROG.search(body)
        if not pm:
            continue
        pgm = _slug(pm.group(1).upper())
        p_uid = uid("Program", pgm)
        if not state.g.has_node(p_uid):
            continue
        dm = RE_CSD_DESC.search(body)
        desc = re.sub(r"\s+", " ", dm.group(1)).strip() if dm else f"CICS transaction {tx_id}"
        tx_uid = uid("Transaction", tx_id)
        if not state.g.has_node(tx_uid):
            state.g.add_node("Transaction", tx_id, tx_id, description=desc)
        ln = _line_of_offset(text, m.start())
        state.g.add_rel("INVOKES", tx_uid, p_uid, evidence=f"{path.name}:{ln}")


def _link_tables_and_rules(state: ParseState) -> None:
    """Link DDL columns to matching copybook fields (including shadows) via MAPS_TO."""
    by_norm: dict[str, list[str]] = {}
    for _, cb_fields in state.fields_by_cb.items():
        for raw_name, f_uid in cb_fields.items():
            norm = raw_name.replace("-", "_")
            by_norm.setdefault(norm, []).append(f_uid)
            parts = norm.split("_", 1)
            if len(parts) == 2 and len(parts[0]) <= 6:
                by_norm.setdefault(parts[1], []).append(f_uid)

    for c_uid, col in state.g.nodes.get("Column", {}).items():
        cname = col["name"].upper()
        for f_uid in dict.fromkeys(by_norm.get(cname, [])):
            state.g.add_rel(
                "MAPS_TO", f_uid, c_uid, confidence="inferred",
                evidence=f"DDL/{col['table']}.ddl",
                reason=f"Matched field {state.g.node(f_uid)['name']} to column {col['name']}",
            )
            if f_uid in state.field_sensitive:
                col["sensitive"] = "true"
            elif col.get("sensitive") == "true":
                state.g.node(f_uid)["sensitive"] = "true"
                state.field_sensitive.add(f_uid)


def _write_csv(path: Path, header: list[str], rows: list[dict[str, Any]]) -> None:
    with path.open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh, lineterminator="\n")
        w.writerow(header)
        for r in rows:
            out = []
            for k in header:
                v = r.get(k, "")
                out.append(LIST_SEP.join(str(x) for x in v) if isinstance(v, list) else str(v))
            w.writerow(out)


def write_all_csvs(g: Graph, out_dir: Path) -> None:
    """Write all 13 nodes_<Label>.csv and all 15 rels_<TYPE>.csv with exact headers."""
    out_dir.mkdir(parents=True, exist_ok=True)
    for old in out_dir.glob("*.csv"):
        old.unlink()
    for label, header in sorted(NODE_HEADERS.items()):
        rows = list(g.nodes.get(label, {}).values())
        _write_csv(out_dir / f"nodes_{label}.csv", header, rows)
    for rel_type, header in sorted(REL_HEADERS.items()):
        rows = g.rels.get(rel_type, [])
        _write_csv(out_dir / f"rels_{rel_type}.csv", header, rows)


def parse_directory(input_dir: Path, out_dir: Path, system_name: str = "CARDDEMO") -> Graph:
    state = ParseState()
    state.system_uid = state.g.add_node(
        "System", _slug(system_name.upper()), _slug(system_name.upper()),
        description=f"AWS CardDemo COBOL/CICS/DB2/VSAM platform ({input_dir.name}).",
        source="carddemo",
    )

    all_files = sorted(p for p in input_dir.rglob("*") if p.is_file())
    ddl_files = [p for p in all_files if p.suffix.lower() in (".ddl", ".sql")]
    cpy_files = [p for p in all_files if p.suffix.lower() in (".cpy", ".dcl")]
    cbl_files = [p for p in all_files if p.suffix.lower() in (".cbl", ".cob")]
    jcl_files = [p for p in all_files if p.suffix.lower() == ".jcl"]
    csd_files = [p for p in all_files if p.suffix.lower() == ".csd"]

    for p in ddl_files:
        _parse_ddl(state, p, input_dir)
    for p in cpy_files:
        _parse_copybook(state, p, input_dir)

    registered: list[tuple[str, Path, list[str], str]] = []
    for p in cbl_files:
        info = _register_program(state, p, input_dir)
        if info is not None:
            registered.append((info[0], p, info[1], info[2]))

    for prog_name, p, lines, domain in registered:
        _parse_program_body(state, prog_name, p, input_dir, lines, domain)

    _link_tables_and_rules(state)

    for p in jcl_files:
        _parse_jcl(state, p)
    for p in csd_files:
        _parse_csd(state, p)

    write_all_csvs(state.g, out_dir)
    return state.g


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument(
        "--input", type=Path,
        default=Path(__file__).resolve().parents[1] / "raw" / "carddemo",
    )
    ap.add_argument(
        "--out", type=Path,
        default=Path(__file__).resolve().parents[1] / "seed_carddemo",
    )
    ap.add_argument("--system", type=str, default="CARDDEMO")
    args = ap.parse_args()
    g = parse_directory(args.input, args.out, args.system)
    counts = g.counts()
    nodes = sum(v for k, v in counts.items() if k.startswith("nodes:"))
    rels = sum(v for k, v in counts.items() if k.startswith("rels:"))
    print(f"Parsed {args.input} -> {args.out}: {nodes} nodes, {rels} relationships")
    for k in sorted(counts):
        print(f"  {k:28s} {counts[k]}")


if __name__ == "__main__":
    main()
