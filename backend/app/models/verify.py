"""Expert verification contract (D-078). Mirror changes in frontend/src/api/types.ts."""

from __future__ import annotations

from pydantic import BaseModel, Field

# One line of plain text: no control characters (keeps logs and the audit trail clean).
LINE = r"^[^\x00-\x1f\x7f]+$"


class VerifyRequest(BaseModel):
    """An expert says where one unresolved call really goes."""
    unknownId: str = Field(max_length=40, pattern=r"^Unknown:[A-Za-z0-9_.-]+$")  # the `?` node
    target: str = Field(min_length=1, max_length=40, pattern=r"^[A-Za-z0-9@#$_-]+$")  # program
    expert: str = Field(min_length=2, max_length=60, pattern=LINE)
    reason: str = Field(min_length=10, max_length=400, pattern=LINE)


class VerifiedCall(BaseModel):
    """A call an expert resolved: now a certain link, with who, when and why on it. Impact
    results list the ones made by programs they reach (the audit trail)."""
    source: str  # program that makes the call
    target: str  # program it really calls
    hint: str  # what the source says, e.g. CALL WS-PGM-NAME
    evidence: str  # where the call is, e.g. ACCTUPD.cbl:778 (kept from the original link)
    expert: str
    reason: str
    verifiedAt: str  # ISO 8601, UTC


class VerifyResult(VerifiedCall):
    """The answer to POST /api/verify."""
    database: str
    riskRefreshed: bool  # false if the precompute file wasn't found (scores then lag)
