"""Realistic vocabulary for the synthetic bank: names, PIC clauses, rule text.

Everything here is static data. Randomness lives in generate.py / demo_story.py.
"""

from __future__ import annotations

# --- Domains and modules ---------------------------------------------------
# domain -> (2-letter program prefix, description, [(module, object noun)])
DOMAINS: dict[str, tuple[str, str, list[tuple[str, str]]]] = {
    "ACCOUNTS": ("AC", "Current and savings accounts: opening, balances, interest, statements.", [
        ("ACCOUNTS-CORE", "account"),
        ("ACCOUNTS-INTEREST", "interest accrual"),
        ("ACCOUNTS-STATEMENTS", "statement"),
        ("ACCOUNTS-ARCHIVE", "closed account"),
    ]),
    "LOANS": ("LN", "Personal and mortgage lending from application to collections.", [
        ("LOANS-ORIGINATION", "loan application"),
        ("LOANS-SERVICING", "loan"),
        ("LOANS-COLLECTIONS", "arrears case"),
        ("LOANS-SCHEDULING", "repayment schedule"),
    ]),
    "CARDS": ("CR", "Debit and credit cards: authorisation, billing and disputes.", [
        ("CARDS-AUTH", "card authorisation"),
        ("CARDS-BILLING", "card statement"),
        ("CARDS-DISPUTES", "card dispute"),
    ]),
    "PAYMENTS": ("PY", "Domestic and international payments, clearing and standing orders.", [
        ("PAYMENTS-POSTING", "payment"),
        ("PAYMENTS-CLEARING", "clearing batch"),
        ("PAYMENTS-SWIFT", "SWIFT message"),
        ("PAYMENTS-STANDING", "standing order"),
    ]),
    "KYC": ("KY", "Know-your-customer onboarding, sanctions screening and periodic review.", [
        ("KYC-ONBOARDING", "customer onboarding"),
        ("KYC-SCREENING", "sanctions screening"),
        ("KYC-REVIEW", "customer review"),
    ]),
    "REPORTING": ("RP", "Regulatory returns, general-ledger feeds and management information.", [
        ("REPORTING-REGULATORY", "regulatory return"),
        ("REPORTING-GL", "general-ledger entry"),
        ("REPORTING-MIS", "management report"),
    ]),
    "TREASURY": ("TR", "Liquidity, FX dealing and position keeping.", [
        ("TREASURY-LIQUIDITY", "liquidity forecast"),
        ("TREASURY-FX", "FX deal"),
        ("TREASURY-POSITIONS", "treasury position"),
    ]),
}

# --- Programs ----------------------------------------------------------------
# verb -> (summary template, default type). {obj} is the module's object noun.
VERBS: dict[str, tuple[str, str]] = {
    "UPD": ("Applies maintenance updates to {obj} records.", "online"),
    "VAL": ("Validates {obj} data against format and business rules.", "online"),
    "INQ": ("Returns {obj} details for online enquiries.", "online"),
    "AUTH": ("Authorises {obj} requests in real time.", "online"),
    "XFER": ("Moves funds for {obj} requests between accounts.", "online"),
    "CALC": ("Calculates {obj} amounts, charges and totals.", "batch"),
    "POST": ("Posts {obj} transactions to the ledger.", "batch"),
    "RPT": ("Produces the daily {obj} report.", "batch"),
    "EXT": ("Extracts {obj} data for downstream systems.", "batch"),
    "MNT": ("Maintains {obj} reference data.", "batch"),
    "LOAD": ("Loads {obj} files received from partners.", "batch"),
    "SYNC": ("Synchronises {obj} data with the central customer file.", "batch"),
    "ARCH": ("Archives expired {obj} records.", "batch"),
    "RECN": ("Reconciles {obj} totals with the general ledger.", "batch"),
    "NOTF": ("Sends {obj} notifications to customers.", "batch"),
    "SCHD": ("Builds the {obj} processing schedule.", "batch"),
    "FEES": ("Assesses {obj} fees and charges.", "batch"),
    "AUDT": ("Writes the {obj} audit trail.", "batch"),
}

# Fixed programs the demo story and questions refer to: name -> (module, type, summary)
FIXED_PROGRAMS: dict[str, tuple[str, str, str]] = {
    "ACCTUPD": ("ACCOUNTS-CORE", "online",
                "Core online account-maintenance program. Applies balance updates from teller and "
                "digital-channel transactions, validates the account through ACCTVAL, posts the "
                "movement to ACCT_BAL and TXN_HIST, and routes special cases through a dynamic "
                "CALL whose target is chosen at run time."),
    "ACCTVAL": ("ACCOUNTS-CORE", "online",
                "Validates customer account numbers (format and check digit) and account status."),
    "ACCTINQ": ("ACCOUNTS-CORE", "online",
                "Returns account and customer details for branch and call-centre enquiries."),
    "ACCTOPEN": ("ACCOUNTS-CORE", "online",
                 "Opens new accounts and allocates the customer account number."),
    "ACCTCLS": ("ACCOUNTS-ARCHIVE", "batch",
                "Closes dormant accounts and moves them to the archive."),
    "ACCTSTMT": ("ACCOUNTS-STATEMENTS", "batch",
                 "Builds monthly account statements from transaction history."),
    "ACCTRECN": ("ACCOUNTS-CORE", "batch",
                 "Reconciles account balances with the general ledger every night."),
    "ACCTSYNC": ("ACCOUNTS-CORE", "batch",
                 "Synchronises customer and account master data with the KYC profile."),
    "ACCTINT1": ("ACCOUNTS-INTEREST", "batch",
                 "Accrues daily interest on savings and current accounts."),
    "PAYPOST": ("PAYMENTS-POSTING", "batch",
                "Posts incoming and outgoing payments to customer accounts."),
    "CRDAUTH": ("CARDS-AUTH", "online",
                "Authorises card transactions against the linked account's available balance."),
    "KYCVAL": ("KYC-ONBOARDING", "online",
               "Validates customer identity data captured during onboarding."),
    "LNCALC01": ("LOANS-SERVICING", "batch",
                 "Calculates loan instalments and interest, and checks the repayment account."),
    "LNACCT01": ("LOANS-SERVICING", "online",
                 "Looks up the repayment account linked to a loan."),
}

# Paragraphs: fixed first/last, middle drawn from this pool (kept in numeric order).
PARA_FIRST = ["0000-MAIN", "1000-INIT"]
PARA_MIDDLE = [
    "2000-PROCESS-TXN", "2100-VALIDATE-INPUT", "2200-READ-ACCOUNT", "2300-CHECK-LIMITS",
    "2400-LOOKUP-CUSTOMER", "3000-UPDATE-BAL", "3100-WRITE-AUDIT", "3200-BUILD-RECORD",
    "4000-CALC-INTEREST", "4100-APPLY-FEES", "5000-WRITE-REPORT", "5100-FORMAT-LINE",
    "6000-SEND-RESPONSE", "7000-HANDLE-ERROR", "8000-CLOSE-FILES",
]
PARA_LAST = "9999-EXIT"

# --- Copybooks and fields ----------------------------------------------------
# (copybook, field prefix, domain or "COMMON")
COPYBOOKS: list[tuple[str, str, str]] = [
    ("SQLCA", "SQL", "COMMON"), ("ERRMSG", "WS-ERR", "COMMON"), ("DATEWRK", "WS-DATE", "COMMON"),
    ("AUDITREC", "AUD", "COMMON"), ("COMMAREA", "CA", "COMMON"),
    ("CUSTREC", "CUST", "ACCOUNTS"), ("ACCTREC", "ACCT", "ACCOUNTS"),
    ("ACCTHIST", "ACCT-HIST", "ACCOUNTS"), ("ACCTPARM", "ACCT-PARM", "ACCOUNTS"),
    ("STMTREC", "STMT", "ACCOUNTS"), ("INTREC", "INT", "ACCOUNTS"), ("TXNREC", "TXN", "ACCOUNTS"),
    ("LNREC", "LN", "LOANS"), ("LNAPPL", "LN-APPL", "LOANS"), ("LNSCHED", "LN-SCHED", "LOANS"),
    ("LNPMT", "LN-PMT", "LOANS"), ("LNCOLL", "LN-COLL", "LOANS"), ("LNPARM", "LN-PARM", "LOANS"),
    ("LNRATE", "LN-RATE", "LOANS"),
    ("CRDREC", "CRD", "CARDS"), ("CRDAUTHR", "CRD-AUTH", "CARDS"),
    ("CRDBILL", "CRD-BILL", "CARDS"), ("CRDDISP", "CRD-DISP", "CARDS"),
    ("CRDLIM", "CRD-LIM", "CARDS"), ("CRDMSG", "CRD-MSG", "CARDS"),
    ("PAYINST", "PAY", "PAYMENTS"), ("PAYSETL", "PAY-SETL", "PAYMENTS"),
    ("PAYMSG", "PAY-MSG", "PAYMENTS"), ("SWIFTMT", "SWIFT", "PAYMENTS"),
    ("STDORD", "SO", "PAYMENTS"), ("PAYFEE", "PAY-FEE", "PAYMENTS"),
    ("PAYHDR", "PAY-HDR", "PAYMENTS"),
    ("KYCPROF", "KYC", "KYC"), ("KYCDOC", "KYC-DOC", "KYC"), ("KYCSCRN", "KYC-SCRN", "KYC"),
    ("KYCRISK", "KYC-RISK", "KYC"), ("KYCADDR", "KYC-ADDR", "KYC"),
    ("RPTHDR", "RPT-HDR", "REPORTING"), ("RPTLINE", "RPT-LINE", "REPORTING"),
    ("GLREC", "GL", "REPORTING"), ("GLMAP", "GL-MAP", "REPORTING"), ("MISREC", "MIS", "REPORTING"),
    ("TRSPOS", "TRS-POS", "TREASURY"), ("TRSFX", "TRS-FX", "TREASURY"),
    ("TRSLIQ", "TRS-LIQ", "TREASURY"), ("TRSDEAL", "TRS-DEAL", "TREASURY"),
    ("TRSRATE", "TRS-RATE", "TREASURY"),
]
SQLCA_FIELDS = [("SQLCODE", "s9"), ("SQLERRM", "x70"), ("SQLSTATE", "x5"), ("SQLWARN0", "x1")]

# attribute suffix -> PIC kind
ATTRIBUTES: list[tuple[str, str]] = [
    ("ACCT-NO", "num10"), ("CUST-ID", "num9"), ("ID", "x12"), ("AMT", "amt"), ("BAL-AMT", "amt"),
    ("AVAIL-BAL", "amt"), ("OPEN-DT", "date"), ("CLOSE-DT", "date"), ("EFF-DT", "date"),
    ("STAT-CD", "x2"), ("TYPE-CD", "x2"), ("NAME", "x30"), ("ADDR-LINE1", "x40"),
    ("POST-CD", "x10"), ("LIMIT-AMT", "amt"), ("RATE", "rate"), ("FLAG", "x1"), ("CNT", "cnt"),
    ("CURR-CD", "x3"), ("BR-CD", "x4"), ("LAST-UPD-TS", "ts"), ("USER-ID", "x8"),
    ("SEQ-NO", "num7"), ("REF-NO", "x16"), ("DESC", "x50"), ("CHNL-CD", "x2"), ("PROD-CD", "x4"),
    ("RISK-CD", "x1"), ("FEE-AMT", "amt"), ("INT-AMT", "amt"), ("DUE-DT", "date"),
    ("TERM-MTHS", "num3"), ("CTRY-CD", "x2"), ("EMAIL", "x60"), ("PHONE-NO", "x15"),
    ("REASON-CD", "x3"), ("BATCH-ID", "x10"), ("RETURN-CD", "num4"), ("PRIORITY", "num1"),
    ("VERSION", "num3"),
]


# Attributes that hold customer identity or money (D-077): their fields, and the columns they
# map to, get `sensitive=true`, which raises a change to them to approval tier 3.
SENSITIVE_ATTRIBUTES = ("ACCT-NO", "CUST-ID", "BAL-AMT", "AVAIL-BAL", "NAME", "ADDR-LINE1",
                        "EMAIL", "PHONE-NO")


def is_sensitive(field: str) -> bool:
    """CUST-ACCT-NO, LN-CUST-ID, CUST-NAME: true. CUST-STAT-CD, USER-ID: false."""
    return any(field == a or field.endswith("-" + a) for a in SENSITIVE_ATTRIBUTES)


def pic_for(kind: str) -> tuple[str, int, str]:
    """PIC kind -> (PIC clause, storage length in bytes, DB2 column type)."""
    if kind == "amt":
        return "PIC S9(13)V99 COMP-3", 8, "DECIMAL(15,2)"
    if kind == "rate":
        return "PIC 9(3)V9(4)", 7, "DECIMAL(7,4)"
    if kind == "date":
        return "PIC 9(8)", 8, "DATE"
    if kind == "ts":
        return "PIC X(26)", 26, "TIMESTAMP"
    if kind == "cnt":
        return "PIC 9(5) COMP", 4, "INTEGER"
    if kind == "s9":
        return "PIC S9(9) COMP", 4, "INTEGER"
    n = int(kind[3:] if kind.startswith("num") else kind[1:])
    if kind.startswith("num"):
        return f"PIC 9({n})", n, f"DECIMAL({n},0)"
    return f"PIC X({n})", n, f"CHAR({n})" if n <= 10 else f"VARCHAR({n})"


def field_name(prefix: str, attr: str) -> str:
    """CUST + CUST-ID -> CUST-ID (no stutter); CUST + NAME -> CUST-NAME."""
    last = prefix.split("-")[-1]
    if attr.startswith(last + "-"):
        attr = attr[len(last) + 1:]
    return f"{prefix}-{attr}"


# --- DB2 tables --------------------------------------------------------------
# (table, schema, source copybook, domain). Columns are derived from the copybook's fields.
TABLES: list[tuple[str, str, str, str]] = [
    ("CUST_MASTER", "ACCTS", "CUSTREC", "ACCOUNTS"), ("ACCT_BAL", "ACCTS", "ACCTREC", "ACCOUNTS"),
    ("TXN_HIST", "ACCTS", "TXNREC", "ACCOUNTS"), ("ACCT_MASTER", "ACCTS", "ACCTREC", "ACCOUNTS"),
    ("ACCT_HOLD", "ACCTS", "ACCTHIST", "ACCOUNTS"), ("STMT_HDR", "ACCTS", "STMTREC", "ACCOUNTS"),
    ("INT_ACCRUAL", "ACCTS", "INTREC", "ACCOUNTS"),
    ("LOAN_MASTER", "LOANS", "LNREC", "LOANS"), ("LOAN_APPL", "LOANS", "LNAPPL", "LOANS"),
    ("LOAN_SCHED", "LOANS", "LNSCHED", "LOANS"), ("LOAN_PMT", "LOANS", "LNPMT", "LOANS"),
    ("LOAN_COLL", "LOANS", "LNCOLL", "LOANS"), ("LOAN_RATE", "LOANS", "LNRATE", "LOANS"),
    ("CARD_MASTER", "CARDS", "CRDREC", "CARDS"), ("CARD_AUTH", "CARDS", "CRDAUTHR", "CARDS"),
    ("CARD_STMT", "CARDS", "CRDBILL", "CARDS"), ("CARD_DISPUTE", "CARDS", "CRDDISP", "CARDS"),
    ("CARD_LIMIT", "CARDS", "CRDLIM", "CARDS"),
    ("PAY_INSTR", "PAYMT", "PAYINST", "PAYMENTS"), ("PAY_SETTLE", "PAYMT", "PAYSETL", "PAYMENTS"),
    ("SWIFT_MSG", "PAYMT", "SWIFTMT", "PAYMENTS"), ("STD_ORDER", "PAYMT", "STDORD", "PAYMENTS"),
    ("PAY_FEE", "PAYMT", "PAYFEE", "PAYMENTS"),
    ("KYC_PROFILE", "KYC", "KYCPROF", "KYC"), ("KYC_DOC", "KYC", "KYCDOC", "KYC"),
    ("KYC_SCREEN", "KYC", "KYCSCRN", "KYC"), ("KYC_RISK", "KYC", "KYCRISK", "KYC"),
    ("GL_ENTRY", "RPT", "GLREC", "REPORTING"), ("GL_MAP", "RPT", "GLMAP", "REPORTING"),
    ("REG_RETURN", "RPT", "RPTHDR", "REPORTING"), ("MIS_SUMMARY", "RPT", "MISREC", "REPORTING"),
    ("TRS_POSITION", "TRSY", "TRSPOS", "TREASURY"), ("FX_DEAL", "TRSY", "TRSFX", "TREASURY"),
    ("LIQ_FORECAST", "TRSY", "TRSLIQ", "TREASURY"), ("TRS_RATE", "TRSY", "TRSRATE", "TREASURY"),
    ("AUDIT_LOG", "COMMON", "AUDITREC", "COMMON"), ("BATCH_CTL", "COMMON", "DATEWRK", "COMMON"),
    ("BRANCH_REF", "COMMON", "ACCTPARM", "COMMON"), ("CURRENCY_REF", "COMMON", "TRSRATE", "COMMON"),
    ("PRODUCT_REF", "COMMON", "ACCTPARM", "COMMON"), ("CALENDAR", "COMMON", "DATEWRK", "COMMON"),
]

# --- Business rules (plain English) -----------------------------------------
RULES: dict[str, list[str]] = {
    "ACCOUNTS": [
        "A dormant account is one with no customer-initiated transaction for 24 months.",
        "Interest on savings accounts is accrued daily and credited on the last business day "
        "of the month.",
        "An account in 'blocked' status may receive credits but no debits.",
        "Accounts opened for minors must have a guardian recorded before the first debit.",
        "Statements are produced monthly for active accounts and yearly for dormant ones.",
        "A hold placed by a court order cannot be released by branch staff.",
        "Joint accounts require both holders' consent to close.",
        "Branch code must be a valid branch from the branch reference table.",
        "Overdraft interest is charged only when the overdrawn balance exceeds the buffer amount.",
        "Closing an account with a non-zero balance must transfer the balance first.",
        "Product changes take effect from the next statement cycle.",
    ],
    "LOANS": [
        "A loan application is declined if the debt-to-income ratio exceeds 45%.",
        "Instalments are due on the same day each month as the drawdown date.",
        "A loan is classed as in arrears after one missed instalment.",
        "Accounts more than 90 days in arrears move to the collections team.",
        "Early repayment fees cannot exceed 2% of the outstanding principal.",
        "Variable rate changes are applied from the next instalment, with 30 days' notice.",
        "A repayment schedule must be regenerated whenever the rate or term changes.",
        "Collateral must be revalued every three years for secured loans.",
        "Interest is calculated on the daily outstanding balance using a 365-day year.",
        "A loan cannot be drawn down until the repayment account is verified.",
        "Payment holidays are limited to two per loan term.",
    ],
    "CARDS": [
        "A card authorisation is declined if it exceeds the available credit limit.",
        "Three wrong PIN attempts block the card until the customer calls the bank.",
        "Disputed amounts are credited provisionally within 10 business days.",
        "The minimum card repayment is 3% of the balance or 25, whichever is higher.",
        "Foreign transactions carry a 2.75% non-sterling fee.",
        "Card limits can only be increased once every six months.",
        "A card reported lost is cancelled immediately and reissued with a new number.",
        "Contactless payments above the limit require PIN verification.",
        "Late payment fees are applied the day after the due date.",
        "Card statements are generated on the customer's chosen statement day.",
    ],
    "PAYMENTS": [
        "A payment is rejected if the debtor account has insufficient available balance.",
        "Payments above 10,000 require a second approver.",
        "SWIFT payments must include a valid BIC for the beneficiary bank.",
        "Standing orders falling on a non-business day are paid on the next business day.",
        "A payment to a new payee is held for fraud review if above 2,500.",
        "Clearing files must be sent before the 15:30 cut-off to settle the same day.",
        "Returned payments are credited back to the originating account within one day.",
        "Payment fees are charged to the debtor unless the instruction says otherwise.",
        "Duplicate payments with the same reference and amount within 24 hours are blocked.",
        "International payments are screened against sanctions lists before release.",
        "A standing order is cancelled after three consecutive failed payments.",
    ],
    "KYC": [
        "A customer cannot open an account until identity and address are verified.",
        "High-risk customers are reviewed every year; others every three years.",
        "Any sanctions-list match must be cleared by compliance before processing continues.",
        "Identity documents must not be expired at the time of verification.",
        "Politically exposed persons are always classed as high risk.",
        "A change of address triggers re-verification of the customer's address.",
        "Customers who fail periodic review have their accounts restricted.",
        "Screening results are kept for at least five years.",
        "Customer risk rating is recalculated after any change to occupation or country.",
        "Onboarding must capture tax residency for every customer.",
    ],
    "REPORTING": [
        "Every ledger posting must balance: total debits equal total credits.",
        "Regulatory returns are submitted by the 15th business day after quarter end.",
        "Accounts are mapped to general-ledger codes through the GL mapping table.",
        "Management reports exclude internal test accounts.",
        "Large exposures above 10% of capital are reported individually.",
        "Unmapped GL entries are written to a suspense account for review.",
        "Month-end reports are frozen once signed off by finance.",
        "Currency amounts are reported in the base currency at the month-end rate.",
        "Reporting extracts must be reconciled with source totals before publication.",
        "Corrections to a submitted return require a resubmission note.",
    ],
    "TREASURY": [
        "The liquidity coverage ratio must stay above 100% at all times.",
        "FX deals above the dealer's limit require desk-head approval.",
        "Positions are revalued at end of day using official closing rates.",
        "Deals must be confirmed with the counterparty within two hours.",
        "A breach of a liquidity threshold raises an alert to treasury management.",
        "Rates older than one business day must not be used for valuation.",
        "Intraday positions are netted per currency before reporting.",
        "Forward deals must have a settlement date at least two business days ahead.",
        "Unconfirmed deals are escalated at the end of the trading day.",
        "Funding gaps above the forecast tolerance must be explained to the ALCO committee.",
    ],
}

# Demo-story rules (exactly 6). target: ("Field", name) or ("Table", name);
# implemented_in: program whose CUST-ACCT-NO-using paragraph implements it.
DEMO_RULES: list[tuple[str, tuple[str, str], str]] = [
    ("Customer account numbers must be exactly 10 digits and pass the modulus-11 check digit.",
     ("Field", "CUST-ACCT-NO"), "ACCTVAL"),
    ("An account number must not be reused within 7 years of the account being closed.",
     ("Field", "CUST-ACCT-NO"), "ACCTOPEN"),
    ("Every customer must have exactly one primary account on the customer master.",
     ("Table", "CUST_MASTER"), "ACCTSYNC"),
    ("If balance is below zero and the account has no overdraft flag, reject the withdrawal.",
     ("Table", "ACCT_BAL"), "ACCTUPD"),
    ("Transaction history older than 7 years is archived and excluded from statements.",
     ("Table", "TXN_HIST"), "ACCTSTMT"),
    ("Changes to customer data must be written to the audit trail in the same unit of work.",
     ("Table", "CUST_MASTER"), "ACCTINQ"),
]

# --- Jobs and transactions -----------------------------------------------------
JOB_FREQ = {
    "DAILY": "Daily 02:00", "NIGHTLY": "Nightly 23:30", "EOD": "End of day 20:00",
    "EOM": "Month end, after close of business", "WEEKLY": "Sundays 04:00",
    "QTR": "Quarter end",
}
JOB_ACTIONS = ["POST", "RECON", "EXTRACT", "BILL", "ACCRUE", "ARCHIVE", "REPORT", "SYNC",
               "SCREEN", "SETTLE", "NOTIFY", "LOAD"]
DOMAIN_JOB_TOKEN = {"ACCOUNTS": "ACCT", "LOANS": "LN", "CARDS": "CRD", "PAYMENTS": "PAY",
                    "KYC": "KYC", "REPORTING": "RPT", "TREASURY": "TRS"}
# name -> (schedule key, programs). Exactly these 4 jobs run the demo-story programs.
DEMO_JOBS: dict[str, tuple[str, list[str]]] = {
    "NIGHTLY-POST": ("NIGHTLY", ["PAYPOST", "ACCTRECN"]),
    "EOM-STMT": ("EOM", ["ACCTINT1", "ACCTSTMT"]),
    "DAILY-RECON": ("DAILY", ["ACCTRECN", "ACCTCLS"]),
    "WEEKLY-CUST-SYNC": ("WEEKLY", ["ACCTSYNC"]),
}
DEMO_TRANSACTIONS = {"AC01": "ACCTUPD", "AC02": "ACCTINQ"}
