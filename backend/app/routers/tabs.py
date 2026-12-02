"""Tabs router — tab catalog search and Guitar Pro download stub."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from app.tab_catalog.provider import TabSearchResponse, search_tabs

router = APIRouter()


@router.get(
    "/tabs/search",
    response_model=TabSearchResponse,
    tags=["Tabs"],
    summary="Search tab catalog (stub until licensed provider)",
)
async def tabs_search(q: str = Query("", description="Free-text song search")) -> TabSearchResponse:
    return search_tabs(q)


@router.get(
    "/tabs/{hit_id}/gp5",
    tags=["Tabs"],
    summary="Download Guitar Pro file for a catalog hit (not implemented)",
)
async def tabs_gp5_download(hit_id: str) -> None:
    _ = hit_id
    raise HTTPException(status_code=501, detail="GP5 download is not available yet. Configure a licensed tab provider (HARMONIQ_TAB_CATALOG).")
