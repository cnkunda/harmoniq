"""Licence/domain tags for Chord Model v2 feature windows (Commit 27, WS2).

The tag is deliberately stored in a **sidecar JSON next to the existing label
sidecar** so the CQT ``.npz`` files stay untouched and every reader remains
backward compatible:

    <dataset>/processed/chord170/<track>.npz.tags.json

Readers first apply the source default below, then overlay any keys present in
the ``.npz`` itself (``license_class``, ``tag_source``, ``performance_id``,
``domain``, ``sr``, ``feature_version``), then overlay the sidecar. Unknown
sources default to ``research`` (fail closed), never to ``clean``.

Fields are the Commit 27 schema:

- ``license_class``: ``clean`` (commercial-safe: CC BY/owned/consented only)
  or ``research`` (NC/academic/ambiguous).
- ``source``: dataset/source identifier (e.g. ``rwc_fine``).
- ``track_id``: the extractor's track id.
- ``performance_id``: groups perspectives/renders of one performance.
- ``domain``: one of ``di``, ``amp``, ``mic``, ``full_mix``, ``demucs_bed``,
  ``synthetic``, ``generated_bed``.
- ``sr``: sample rate of the audio used to build the features.
- ``feature_version``: extractor/schema version.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Iterable

import numpy as np

FEATURE_VERSION = "cqt144-hop0.1-l1-v1"
DEFAULT_SR = 44100

LICENSE_CLEAN = "clean"
LICENSE_RESEARCH = "research"
VALID_LICENSE_CLASSES = frozenset({LICENSE_CLEAN, LICENSE_RESEARCH})

VALID_DOMAINS = frozenset(
    {"di", "amp", "mic", "full_mix", "demucs_bed", "synthetic", "generated_bed"}
)

#: Conservative source defaults. Anything not listed is ``research``.
#: ``clean`` means the primary record says CC BY / owned / consented only.
SOURCE_DEFAULTS: dict[str, dict[str, Any]] = {
    # CC BY 4.0, performed acoustic guitar (GuitarSet provides mic + hex;
    # this cache is the mono mix).
    "guitarset": {"license_class": LICENSE_CLEAN, "domain": "mic"},
    "guitarset_fine": {"license_class": LICENSE_CLEAN, "domain": "mic"},
    # CC BY 4.0; the current cache is the direct-input condition.
    "guitar_techs": {"license_class": LICENSE_CLEAN, "domain": "di"},
    "guitar_techs_fine": {"license_class": LICENSE_CLEAN, "domain": "di"},
    # CC BY 4.0 electric guitar; treated as a DI-style source.
    "egset12": {"license_class": LICENSE_CLEAN, "domain": "di"},
    "egset12_fine": {"license_class": LICENSE_CLEAN, "domain": "di"},
    # CC BY-NC-ND 4.0 (IDMT academic licence).
    "idmt_smt_guitar": {"license_class": LICENSE_RESEARCH, "domain": "di"},
    "idmt_smt_guitar_fine": {"license_class": LICENSE_RESEARCH, "domain": "di"},
    "idmt_chords": {"license_class": LICENSE_RESEARCH, "domain": "di"},
    "idmt_chords_fine": {"license_class": LICENSE_RESEARCH, "domain": "di"},
    # CC BY-NC 4.0; full mixes.
    "rwc": {"license_class": LICENSE_RESEARCH, "domain": "full_mix"},
    "rwc_fine": {"license_class": LICENSE_RESEARCH, "domain": "full_mix"},
    # Slakh is nominally CC BY 4.0, but the underlying MIDI/compositions and
    # mirrors are ambiguous; keep it CLEAN only with the caveat recorded in
    # LICENCE_TRACKS.md. The audio is rendered, not recorded.
    "slakh": {"license_class": LICENSE_CLEAN, "domain": "synthetic", "sr": 16000},
    "slakh_fine": {"license_class": LICENSE_CLEAN, "domain": "synthetic", "sr": 16000},
    "slakh_balanced": {"license_class": LICENSE_CLEAN, "domain": "synthetic", "sr": 16000},
    # Generated locally from NC annotations (JAAH) -> research.
    "synthetic_guitar": {"license_class": LICENSE_RESEARCH, "domain": "synthetic"},
    "vst_synthetic": {"license_class": LICENSE_RESEARCH, "domain": "synthetic"},
    # MuQ features are CC BY-NC 4.0 weights.
    "muq": {"license_class": LICENSE_RESEARCH, "domain": "full_mix"},
    # Teacher/pseudo-label sources: BTC weights NC/ambiguous, YouTube ToS,
    # Demucs weights research-only.
    "pseudo_v2": {"license_class": LICENSE_RESEARCH, "domain": "demucs_bed"},
    "pseudo_btc": {"license_class": LICENSE_RESEARCH, "domain": "demucs_bed"},
    "w1": {"license_class": LICENSE_RESEARCH, "domain": "full_mix"},
    "youtube_crawl": {"license_class": LICENSE_RESEARCH, "domain": "full_mix"},
    "chord_mix": {"license_class": LICENSE_RESEARCH, "domain": "demucs_bed"},
    "user_corrections": {"license_class": LICENSE_RESEARCH, "domain": "mic"},
    "generated_bed": {"license_class": LICENSE_RESEARCH, "domain": "generated_bed"},
    "jam_bed": {"license_class": LICENSE_RESEARCH, "domain": "generated_bed"},
}

_PERSPECTIVE_SUFFIXES = (
    "_directinput",
    "_micamp",
    "_ego",
    "_exo",
    "_di",
    "_amp",
    "_mic",
)


def _decode(value: Any) -> str:
    """Decode an npz scalar/0-d array to a plain string."""
    if isinstance(value, np.ndarray):
        value = value.item() if value.shape == () else value.flat[0]
    if isinstance(value, (bytes, np.bytes_)):
        return bytes(value).decode("utf-8", "replace")
    return str(value)


def _normalize_source(source: str | None) -> str:
    """Normalize a source name to the default-table key."""
    if not source:
        return ""
    return str(source).strip().lower()


def default_performance_id(source: str | None, track_id: str) -> str:
    """Group perspectives of one performance by stripping known suffixes."""
    del source  # source is part of the signature for future per-source rules
    tid = str(track_id)
    lowered = tid.lower()
    for suffix in _PERSPECTIVE_SUFFIXES:
        if lowered.endswith(suffix):
            return tid[: -len(suffix)]
    return tid


def default_tags(
    source: str | None,
    track_id: str,
    *,
    performance_id: str | None = None,
) -> dict[str, Any]:
    """Return the conservative default tag dict for a source/track."""
    key = _normalize_source(source)
    base = SOURCE_DEFAULTS.get(key, {})
    license_class = base.get("license_class", LICENSE_RESEARCH)
    domain = base.get("domain", "full_mix")
    return {
        "license_class": license_class,
        "source": key or (str(source) if source else "unknown"),
        "track_id": str(track_id),
        "performance_id": performance_id or default_performance_id(source, track_id),
        "domain": domain,
        "sr": int(base.get("sr", DEFAULT_SR)),
        "feature_version": FEATURE_VERSION,
    }


def tag_sidecar_path(npz_path: Path | str) -> Path:
    """Return ``<dataset>/processed/chord170/<track>.npz.tags.json``."""
    npz_path = Path(npz_path)
    return npz_path.parent.parent / "chord170" / f"{npz_path.name}.tags.json"


def _validate(tags: dict[str, Any], *, where: str) -> dict[str, Any]:
    license_class = tags.get("license_class")
    if license_class not in VALID_LICENSE_CLASSES:
        raise ValueError(
            f"{where}: license_class must be one of {sorted(VALID_LICENSE_CLASSES)}, "
            f"got {license_class!r}"
        )
    domain = tags.get("domain")
    if domain not in VALID_DOMAINS:
        raise ValueError(
            f"{where}: domain must be one of {sorted(VALID_DOMAINS)}, got {domain!r}"
        )
    sr = int(tags.get("sr", DEFAULT_SR))
    if sr <= 0:
        raise ValueError(f"{where}: sr must be positive, got {sr!r}")
    return {
        "license_class": license_class,
        "source": str(tags.get("source") or "unknown"),
        "track_id": str(tags.get("track_id") or ""),
        "performance_id": str(tags.get("performance_id") or tags.get("track_id") or ""),
        "domain": domain,
        "sr": sr,
        "feature_version": str(tags.get("feature_version") or FEATURE_VERSION),
    }


def read_tags(
    npz_path: Path | str,
    *,
    source: str | None = None,
    track_id: str | None = None,
) -> dict[str, Any]:
    """Read tags with precedence: defaults < npz keys < sidecar JSON.

    Missing files/keys are not an error: older caches remain readable.
    """
    npz_path = Path(npz_path)
    detected_source = source
    detected_track = track_id
    npz_overlay: dict[str, Any] = {}

    if npz_path.exists():
        with np.load(npz_path, allow_pickle=True) as data:
            files = set(data.files)
            if detected_source is None and "source" in files:
                detected_source = _decode(data["source"])
            if detected_track is None and "track_id" in files:
                detected_track = _decode(data["track_id"])
            for key in ("license_class", "domain", "performance_id", "sr", "feature_version"):
                if key in files:
                    npz_overlay[key] = _decode(data[key])
            if "tag_source" in files:
                npz_overlay["source"] = _decode(data["tag_source"])

    if detected_track is None:
        detected_track = npz_path.stem
    if detected_source is None:
        detected_source = npz_path.parent.parent.parent.name

    tags = default_tags(detected_source, detected_track)
    tags.update({k: v for k, v in npz_overlay.items() if v not in (None, "")})

    sidecar = tag_sidecar_path(npz_path)
    if sidecar.exists():
        payload = json.loads(sidecar.read_text(encoding="utf-8"))
        if not isinstance(payload, dict):
            raise ValueError(f"{sidecar}: tag sidecar must be a JSON object")
        tags.update({k: v for k, v in payload.items() if v not in (None, "")})

    return _validate(tags, where=str(npz_path))


def write_tags(
    npz_path: Path | str,
    tags: dict[str, Any],
    *,
    force: bool = False,
) -> Path:
    """Write a tag sidecar, merging with the existing/default tags."""
    npz_path = Path(npz_path)
    sidecar = tag_sidecar_path(npz_path)
    if sidecar.exists() and not force:
        raise FileExistsError(f"{sidecar} already exists; pass force=True to overwrite")
    merged = read_tags(npz_path)
    merged.update({k: v for k, v in tags.items() if v not in (None, "")})
    validated = _validate(merged, where=str(npz_path))
    sidecar.parent.mkdir(parents=True, exist_ok=True)
    sidecar.write_text(
        json.dumps(validated, indent=2, sort_keys=True) + "\n",
        encoding="utf-8",
    )
    return sidecar


def is_clean(tags: dict[str, Any]) -> bool:
    """True only for an explicitly CLEAN tag."""
    return tags.get("license_class") == LICENSE_CLEAN


def backfill_tags(
    data_dir: Path | str,
    *,
    source: str | None = None,
    force: bool = False,
    dry_run: bool = False,
) -> list[Path]:
    """Write tag sidecars for every ``processed/cqt/*.npz`` under ``data_dir``.

    ``source`` overrides the source inferred from each npz. Existing sidecars
    are skipped unless ``force``. Returns the sidecar paths that were written
    (or would be written when ``dry_run``).
    """
    cqt_dir = Path(data_dir) / "processed" / "cqt"
    written: list[Path] = []
    for npz_path in sorted(cqt_dir.glob("*.npz")):
        sidecar = tag_sidecar_path(npz_path)
        if sidecar.exists() and not force:
            continue
        tags = read_tags(npz_path, source=source)
        if dry_run:
            written.append(sidecar)
            continue
        write_tags(npz_path, tags, force=force)
        written.append(sidecar)
    return written


def iter_tagged_tracks(
    data_dir: Path | str,
    *,
    license_class: str | None = None,
    source: str | None = None,
) -> Iterable[tuple[Path, dict[str, Any]]]:
    """Yield ``(npz_path, tags)`` for tracks matching a licence filter."""
    if license_class is not None and license_class not in VALID_LICENSE_CLASSES:
        raise ValueError(f"invalid license_class: {license_class!r}")
    cqt_dir = Path(data_dir) / "processed" / "cqt"
    for npz_path in sorted(cqt_dir.glob("*.npz")):
        tags = read_tags(npz_path, source=source)
        if license_class is not None and tags["license_class"] != license_class:
            continue
        yield npz_path, tags
