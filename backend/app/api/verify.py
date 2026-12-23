"""POST /api/verify (D-078): an expert resolves one unresolved call. The app's only write
endpoint. Refused on a hosted copy (D-081), where one visitor must not change the graph for
everybody else."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException

from app.config import get_settings
from app.db import verify as db_verify
from app.models.verify import VerifyRequest, VerifyResult

router = APIRouter()


@router.post("/verify", response_model=VerifyResult)
async def verify_call(body: VerifyRequest) -> VerifyResult:
    if get_settings().hosted:
        raise HTTPException(403, "This hosted copy is read-only: nobody can change the shared "
                                 "graph. Run LegacyLens locally to verify calls.")
    try:
        return await db_verify.verify(body)
    except db_verify.VerifyError as exc:
        raise HTTPException(exc.status, str(exc)) from exc
