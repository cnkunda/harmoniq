"""Session router — Orient phase clip generation."""

from __future__ import annotations

from fastapi import APIRouter

from app.lyria_clip import generate_orient_clip
from app.schemas import OrientClipRequest, OrientClipResponse

router = APIRouter()


@router.post(
    "/session/orient-clip",
    response_model=OrientClipResponse,
    tags=["Session"],
    summary="POST /session/orient-clip — generate orient clip for Orient phase",
)
async def orient_clip(req: OrientClipRequest):
    clip_result = await generate_orient_clip(
        style_label=req.style_label, technique=req.technique,
        key=req.key, bpm=req.bpm, job_id=req.job_id,
    )
    return OrientClipResponse(
        wav_path=clip_result["wav_path"], annotation=clip_result["annotation"],
        duration=clip_result["duration"],
        used_placeholder=clip_result["used_placeholder"],
        placeholder_reason=clip_result["placeholder_reason"],
        annotation_source=clip_result.get("annotation_source", "template"),
    )
