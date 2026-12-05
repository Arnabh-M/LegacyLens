"""Phase 7 lens endpoints: knowledge cards and the dependency matrix (read-only)."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Query

from app.db import cards as card_queries
from app.db import matrix as matrix_queries
from app.models.lenses import CardsRequest, ComponentCard, MatrixLink, MatrixPayload

router = APIRouter()

Id = Annotated[str, Query(max_length=140)]


@router.post("/cards", response_model=list[ComponentCard])
async def cards(body: CardsRequest) -> list[ComponentCard]:
    """One knowledge card per id (up to 150), in the order asked."""
    return await card_queries.cards(tuple(body.ids))


@router.get("/matrix", response_model=MatrixPayload)
async def matrix(module: Annotated[str | None, Query(max_length=140)] = None) -> MatrixPayload:
    """Modules × modules, or (with `module=Module:X`) the programs inside one module."""
    if module:
        return await matrix_queries.program_matrix(module)
    return await matrix_queries.module_matrix()


@router.get("/matrix/links", response_model=list[MatrixLink])
async def matrix_links(source: Id, target: Id) -> list[MatrixLink]:
    """The program-level links behind one matrix cell, with evidence."""
    return await matrix_queries.links(source, target)
