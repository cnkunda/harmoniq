"""Spotify router — OAuth, playback, search, recommendations, playlists, player controls."""

from __future__ import annotations

import logging
import os
from typing import Literal

from fastapi import APIRouter, HTTPException, Path as FastPath, Query, Request, Response
from fastapi.responses import RedirectResponse

import app.spotify as spotify_api
from app.schemas import (
    SpotifyAvailableGenreSeeds,
    SpotifyPlaybackState,
    SpotifyPlaylistDetail,
    SpotifyPlaylistItems,
    SpotifyPlaylistList,
    SpotifyRecommendationsResult,
    SpotifySearchResult,
)

logger = logging.getLogger("harmoniq.api.spotify")

router = APIRouter()


@router.get(
    "/auth/spotify",
    tags=["Spotify"],
    summary="GET /auth/spotify — start OAuth (redirect or JSON authorize URL)",
    response_model=None,
)
async def auth_spotify_start(
    client_session: str = Query(..., min_length=1, max_length=256),
    format: str = Query("redirect", description="`redirect` (302 to Spotify) or `json`"),
    platform: str = Query("web", description="`web` or `native` — controls post-login redirect target"),
):
    if spotify_api.spotify_feature_disabled():
        raise HTTPException(status_code=503, detail="Spotify integration disabled (HARMONIQ_SKIP_SPOTIFY=1).")
    rp: Literal["native", "web"] = "native" if platform.strip().lower() == "native" else "web"
    try:
        _, authorize_url = spotify_api.begin_authorization(client_session, return_platform=rp)
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e)) from e
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    fmt = format.strip().lower()
    if fmt == "json":
        return {"authorize_url": authorize_url}
    return RedirectResponse(url=authorize_url, status_code=302)


@router.get(
    "/auth/spotify/callback",
    tags=["Spotify"],
    summary="GET /auth/spotify/callback — Spotify OAuth redirect",
)
async def auth_spotify_callback(request: Request) -> RedirectResponse:
    if spotify_api.spotify_feature_disabled():
        raise HTTPException(status_code=503, detail="Spotify integration disabled (HARMONIQ_SKIP_SPOTIFY=1).")
    qp = request.query_params
    err = qp.get("error")
    state = (qp.get("state") or "").strip()
    code = qp.get("code")
    if err:
        popped = spotify_api.pop_pending_for_state(state) if state else None
        if popped:
            cs, rp = popped
            return RedirectResponse(spotify_api.oauth_failure_redirect(rp, cs))
        return RedirectResponse(spotify_api.oauth_failure_redirect("web", ""))
    if not code or not state:
        raise HTTPException(status_code=400, detail="Missing code or state.")
    try:
        cs, plat = await spotify_api.exchange_code(str(code), state)
    except ValueError as exc:
        logger.warning("Spotify OAuth exchange failed: %s", exc)
        popped = spotify_api.pop_pending_for_state(state)
        if popped:
            cs2, rp2 = popped
            return RedirectResponse(spotify_api.oauth_failure_redirect(rp2, cs2))
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return RedirectResponse(url=spotify_api.post_login_redirect(plat, cs))


@router.delete(
    "/auth/spotify",
    tags=["Spotify"],
    summary="DELETE /auth/spotify — revoke server-side Spotify session",
)
async def auth_spotify_disconnect(client_session: str = Query(..., min_length=1, max_length=256)) -> Response:
    if spotify_api.spotify_feature_disabled():
        raise HTTPException(status_code=503, detail="Spotify integration disabled (HARMONIQ_SKIP_SPOTIFY=1).")
    spotify_api.disconnect_client(client_session)
    return Response(status_code=204)


@router.get(
    "/spotify/playback",
    response_model=SpotifyPlaybackState,
    tags=["Spotify"],
    summary="GET /spotify/playback — normalized current playback state",
)
async def spotify_playback(client_session: str = Query(..., min_length=1, max_length=256)) -> SpotifyPlaybackState:
    if spotify_api.spotify_feature_disabled():
        raise HTTPException(status_code=503, detail="Spotify integration disabled (HARMONIQ_SKIP_SPOTIFY=1).")
    if os.getenv("HARMONIQ_SKIP_SPOTIFY_PLAYBACK", "").strip() == "1":
        raise HTTPException(status_code=503, detail="Spotify playback-follow disabled (HARMONIQ_SKIP_SPOTIFY_PLAYBACK=1).")
    try:
        return await spotify_api.get_playback_state(client_session)
    except spotify_api.SpotifySessionExpired as e:
        raise HTTPException(status_code=401, detail=str(e)) from e
    except PermissionError as e:
        raise HTTPException(status_code=403, detail=str(e)) from e
    except RuntimeError as e:
        raise HTTPException(status_code=409, detail=str(e)) from e


@router.get(
    "/spotify/search",
    response_model=SpotifySearchResult,
    tags=["Spotify"],
    summary="Search the Spotify catalog",
)
async def spotify_search(
    client_session: str = Query(..., min_length=1, max_length=256),
    q: str = Query(..., min_length=1, description="Search query"),
    type: str = Query("track,artist,album", description="Comma-separated item types: track,artist,album,playlist,show,episode,audiobook"),
    limit: int = Query(10, ge=1, le=50),
    offset: int = Query(0, ge=0, le=1000),
):
    if spotify_api.spotify_feature_disabled():
        raise HTTPException(status_code=503, detail="Spotify integration disabled (HARMONIQ_SKIP_SPOTIFY=1).")
    try:
        result = await spotify_api.search(client_session, q, type_filter=type, limit=limit, offset=offset)
        return result
    except spotify_api.SpotifySessionExpired as e:
        raise HTTPException(status_code=401, detail=str(e)) from e
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except PermissionError as e:
        raise HTTPException(status_code=403, detail=str(e)) from e
    except RuntimeError as e:
        raise HTTPException(status_code=502, detail=str(e)) from e


@router.get(
    "/spotify/recommendations",
    response_model=SpotifyRecommendationsResult,
    tags=["Spotify"],
    summary="Get track recommendations based on seeds",
)
async def spotify_recommendations(
    client_session: str = Query(..., min_length=1, max_length=256),
    seed_artists: str = Query("", description="Comma-separated seed artist IDs"),
    seed_genres: str = Query("", description="Comma-separated seed genre names"),
    seed_tracks: str = Query("", description="Comma-separated seed track IDs"),
    limit: int = Query(20, ge=1, le=100),
    market: str = Query("", description="Market code (e.g. US)"),
):
    if spotify_api.spotify_feature_disabled():
        raise HTTPException(status_code=503, detail="Spotify integration disabled (HARMONIQ_SKIP_SPOTIFY=1).")
    artists = seed_artists.strip() or None
    genres = seed_genres.strip() or None
    tracks = seed_tracks.strip() or None
    if not artists and not genres and not tracks:
        raise HTTPException(status_code=400, detail="At least one of seed_artists, seed_genres, or seed_tracks must be provided.")
    m = market.strip() or None
    try:
        result = await spotify_api.get_recommendations(
            client_session,
            seed_artists=artists,
            seed_genres=genres,
            seed_tracks=tracks,
            limit=limit,
            market=m,
        )
        return result
    except spotify_api.SpotifySessionExpired as e:
        raise HTTPException(status_code=401, detail=str(e)) from e
    except PermissionError as e:
        raise HTTPException(status_code=403, detail=str(e)) from e
    except RuntimeError as e:
        raise HTTPException(status_code=502, detail=str(e)) from e


@router.get(
    "/spotify/recommendations/available-genre-seeds",
    response_model=SpotifyAvailableGenreSeeds,
    tags=["Spotify"],
    summary="Get available genre seeds for recommendations",
)
async def spotify_available_genre_seeds(
    client_session: str = Query(..., min_length=1, max_length=256),
):
    if spotify_api.spotify_feature_disabled():
        raise HTTPException(status_code=503, detail="Spotify integration disabled (HARMONIQ_SKIP_SPOTIFY=1).")
    try:
        result = await spotify_api.get_available_genre_seeds(client_session)
        return result
    except spotify_api.SpotifySessionExpired as e:
        raise HTTPException(status_code=401, detail=str(e)) from e
    except PermissionError as e:
        raise HTTPException(status_code=403, detail=str(e)) from e
    except RuntimeError as e:
        raise HTTPException(status_code=502, detail=str(e)) from e


@router.get(
    "/spotify/playlists",
    response_model=SpotifyPlaylistList,
    tags=["Spotify"],
    summary="Get current user's playlists",
)
async def spotify_playlists(
    client_session: str = Query(..., min_length=1, max_length=256),
    limit: int = Query(20, ge=1, le=50),
    offset: int = Query(0, ge=0),
):
    if spotify_api.spotify_feature_disabled():
        raise HTTPException(status_code=503, detail="Spotify integration disabled (HARMONIQ_SKIP_SPOTIFY=1).")
    try:
        return await spotify_api.get_current_user_playlists(client_session, limit=limit, offset=offset)
    except spotify_api.SpotifySessionExpired as e:
        raise HTTPException(status_code=401, detail=str(e)) from e
    except PermissionError as e:
        raise HTTPException(status_code=403, detail=str(e)) from e
    except RuntimeError as e:
        raise HTTPException(status_code=502, detail=str(e)) from e


@router.get(
    "/spotify/playlists/{playlist_id}",
    response_model=SpotifyPlaylistDetail,
    tags=["Spotify"],
    summary="Get a playlist by ID",
)
async def spotify_playlist_detail(
    client_session: str = Query(..., min_length=1, max_length=256),
    playlist_id: str = FastPath(..., min_length=1, description="Spotify playlist ID"),
    market: str = Query("", description="Market code (e.g. US)"),
    fields: str = Query("", description="Fields filter (e.g. name,owner,tracks.total)"),
):
    if spotify_api.spotify_feature_disabled():
        raise HTTPException(status_code=503, detail="Spotify integration disabled (HARMONIQ_SKIP_SPOTIFY=1).")
    m = market.strip() or None
    f = fields.strip() or None
    try:
        return await spotify_api.get_playlist(client_session, playlist_id, market=m, fields=f)
    except spotify_api.SpotifySessionExpired as e:
        raise HTTPException(status_code=401, detail=str(e)) from e
    except PermissionError as e:
        raise HTTPException(status_code=403, detail=str(e)) from e
    except RuntimeError as e:
        raise HTTPException(status_code=502, detail=str(e)) from e


@router.get(
    "/spotify/playlists/{playlist_id}/items",
    response_model=SpotifyPlaylistItems,
    tags=["Spotify"],
    summary="Get items in a playlist",
)
async def spotify_playlist_items(
    client_session: str = Query(..., min_length=1, max_length=256),
    playlist_id: str = FastPath(..., min_length=1, description="Spotify playlist ID"),
    limit: int = Query(100, ge=1, le=100),
    offset: int = Query(0, ge=0),
    market: str = Query("", description="Market code (e.g. US)"),
    fields: str = Query("", description="Fields filter"),
):
    if spotify_api.spotify_feature_disabled():
        raise HTTPException(status_code=503, detail="Spotify integration disabled (HARMONIQ_SKIP_SPOTIFY=1).")
    m = market.strip() or None
    f = fields.strip() or None
    try:
        return await spotify_api.get_playlist_items(client_session, playlist_id, limit=limit, offset=offset, market=m, fields=f)
    except spotify_api.SpotifySessionExpired as e:
        raise HTTPException(status_code=401, detail=str(e)) from e
    except PermissionError as e:
        raise HTTPException(status_code=403, detail=str(e)) from e
    except RuntimeError as e:
        raise HTTPException(status_code=502, detail=str(e)) from e


@router.put(
    "/spotify/player/play",
    status_code=204,
    tags=["Spotify"],
    summary="Start/Resume playback (Premium required)",
)
async def spotify_player_play(
    client_session: str = Query(..., min_length=1, max_length=256),
    device_id: str = Query("", description="Target device ID (optional)"),
    context_uri: str = Query("", description="Context URI (album/artist/playlist)"),
    uris: str = Query("", description="Comma-separated track URIs to play"),
    position_ms: int = Query(0, ge=0, description="Start position in ms"),
):
    if spotify_api.spotify_feature_disabled():
        raise HTTPException(status_code=503, detail="Spotify integration disabled (HARMONIQ_SKIP_SPOTIFY=1).")
    did = device_id.strip() or None
    cu = context_uri.strip() or None
    uris_list = [u.strip() for u in uris.split(",") if u.strip()] if uris.strip() else None
    pos = position_ms if position_ms > 0 else None
    try:
        await spotify_api.start_playback(
            client_session,
            device_id=did,
            context_uri=cu,
            uris=uris_list,
            position_ms=pos,
        )
        return Response(status_code=204)
    except spotify_api.SpotifySessionExpired as e:
        raise HTTPException(status_code=401, detail=str(e)) from e
    except PermissionError as e:
        raise HTTPException(status_code=403, detail=str(e)) from e
    except RuntimeError as e:
        raise HTTPException(status_code=409, detail=str(e)) from e


@router.put(
    "/spotify/player/pause",
    status_code=204,
    tags=["Spotify"],
    summary="Pause playback (Premium required)",
)
async def spotify_player_pause(
    client_session: str = Query(..., min_length=1, max_length=256),
    device_id: str = Query("", description="Target device ID (optional)"),
):
    if spotify_api.spotify_feature_disabled():
        raise HTTPException(status_code=503, detail="Spotify integration disabled (HARMONIQ_SKIP_SPOTIFY=1).")
    did = device_id.strip() or None
    try:
        await spotify_api.pause_playback(client_session, device_id=did)
        return Response(status_code=204)
    except spotify_api.SpotifySessionExpired as e:
        raise HTTPException(status_code=401, detail=str(e)) from e
    except PermissionError as e:
        raise HTTPException(status_code=403, detail=str(e)) from e
    except RuntimeError as e:
        raise HTTPException(status_code=409, detail=str(e)) from e


@router.post(
    "/spotify/player/next",
    status_code=204,
    tags=["Spotify"],
    summary="Skip to next track (Premium required)",
)
async def spotify_player_next(
    client_session: str = Query(..., min_length=1, max_length=256),
    device_id: str = Query("", description="Target device ID (optional)"),
):
    if spotify_api.spotify_feature_disabled():
        raise HTTPException(status_code=503, detail="Spotify integration disabled (HARMONIQ_SKIP_SPOTIFY=1).")
    did = device_id.strip() or None
    try:
        await spotify_api.skip_to_next(client_session, device_id=did)
        return Response(status_code=204)
    except spotify_api.SpotifySessionExpired as e:
        raise HTTPException(status_code=401, detail=str(e)) from e
    except PermissionError as e:
        raise HTTPException(status_code=403, detail=str(e)) from e
    except RuntimeError as e:
        raise HTTPException(status_code=409, detail=str(e)) from e


@router.post(
    "/spotify/player/previous",
    status_code=204,
    tags=["Spotify"],
    summary="Skip to previous track (Premium required)",
)
async def spotify_player_previous(
    client_session: str = Query(..., min_length=1, max_length=256),
    device_id: str = Query("", description="Target device ID (optional)"),
):
    if spotify_api.spotify_feature_disabled():
        raise HTTPException(status_code=503, detail="Spotify integration disabled (HARMONIQ_SKIP_SPOTIFY=1).")
    did = device_id.strip() or None
    try:
        await spotify_api.skip_to_previous(client_session, device_id=did)
        return Response(status_code=204)
    except spotify_api.SpotifySessionExpired as e:
        raise HTTPException(status_code=401, detail=str(e)) from e
    except PermissionError as e:
        raise HTTPException(status_code=403, detail=str(e)) from e
    except RuntimeError as e:
        raise HTTPException(status_code=409, detail=str(e)) from e


@router.put(
    "/spotify/player/seek",
    status_code=204,
    tags=["Spotify"],
    summary="Seek to position in current track (Premium required)",
)
async def spotify_player_seek(
    client_session: str = Query(..., min_length=1, max_length=256),
    position_ms: int = Query(..., ge=0, description="Position in milliseconds"),
    device_id: str = Query("", description="Target device ID (optional)"),
):
    if spotify_api.spotify_feature_disabled():
        raise HTTPException(status_code=503, detail="Spotify integration disabled (HARMONIQ_SKIP_SPOTIFY=1).")
    did = device_id.strip() or None
    try:
        await spotify_api.seek_to_position(client_session, position_ms, device_id=did)
        return Response(status_code=204)
    except spotify_api.SpotifySessionExpired as e:
        raise HTTPException(status_code=401, detail=str(e)) from e
    except PermissionError as e:
        raise HTTPException(status_code=403, detail=str(e)) from e
    except RuntimeError as e:
        raise HTTPException(status_code=409, detail=str(e)) from e
