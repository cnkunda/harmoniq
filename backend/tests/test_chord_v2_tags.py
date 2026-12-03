"""Tests for Commit 27 WS2 licence/domain tagging and the clean-only loader."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pytest

_BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from scripts.chord_v2_tags import (  # noqa: E402
    DEFAULT_SR,
    FEATURE_VERSION,
    LICENSE_CLEAN,
    LICENSE_RESEARCH,
    backfill_tags,
    default_performance_id,
    default_tags,
    is_clean,
    iter_tagged_tracks,
    read_tags,
    tag_sidecar_path,
    write_tags,
)


def _write_npz(
    root: Path,
    name: str,
    *,
    source: str,
    track_id: str | None = None,
    split: str = "train",
    n_windows: int = 3,
    tag_keys: dict | None = None,
) -> Path:
    cqt = root / "processed" / "cqt"
    cqt.mkdir(parents=True, exist_ok=True)
    path = cqt / f"{name}.npz"
    payload = {
        "features": np.zeros((n_windows, 16, 144), dtype=np.float32),
        "labels": np.zeros((n_windows,), dtype=np.int64),
        "track_id": np.bytes_(track_id or name),
        "split": np.bytes_(split),
        "source": np.bytes_(source),
    }
    for key, value in (tag_keys or {}).items():
        payload[key] = np.bytes_(value) if isinstance(value, str) else value
    np.savez_compressed(path, **payload)
    return path


@pytest.mark.parametrize(
    "source,expected",
    [
        ("guitarset_fine", LICENSE_CLEAN),
        ("guitar_techs_fine", LICENSE_CLEAN),
        ("egset12_fine", LICENSE_CLEAN),
        ("slakh_balanced", LICENSE_CLEAN),
        ("idmt_smt_guitar_fine", LICENSE_RESEARCH),
        ("rwc_fine", LICENSE_RESEARCH),
        ("synthetic_guitar", LICENSE_RESEARCH),
        ("pseudo_btc", LICENSE_RESEARCH),
        ("youtube_crawl", LICENSE_RESEARCH),
        ("muq", LICENSE_RESEARCH),
        ("slakh_fine", LICENSE_CLEAN),
        ("unknown_source", LICENSE_RESEARCH),
    ],
)
def test_default_license_class(source: str, expected: str) -> None:
    tags = default_tags(source, "track-1")
    assert tags["license_class"] == expected
    assert tags["sr"] == (16000 if "slakh" in source else DEFAULT_SR)
    assert tags["feature_version"] == FEATURE_VERSION
    assert is_clean(tags) is (expected == LICENSE_CLEAN)


def test_slakh_bandlimited_sample_rate() -> None:
    assert default_tags("slakh_fine", "Track1")["sr"] == 16000
    assert default_tags("guitarset_fine", "t")["sr"] == 44100


def test_unknown_source_fails_closed_to_research() -> None:
    tags = default_tags("never-heard-of-this", "track-1")
    assert tags["license_class"] == LICENSE_RESEARCH


def test_performance_id_groups_guitar_techs_perspectives() -> None:
    assert default_performance_id("guitar_techs_fine", "piece_01_directinput") == "piece_01"
    assert default_performance_id("guitar_techs_fine", "piece_01_micamp") == "piece_01"
    assert default_performance_id("guitarset_fine", "00_BN1-129-Eb_comp") == "00_BN1-129-Eb_comp"


def test_read_tags_backward_compatible_without_sidecar(tmp_path: Path) -> None:
    path = _write_npz(tmp_path, "old_track", source="rwc_fine")
    tags = read_tags(path)
    assert tags["source"] == "rwc_fine"
    assert tags["license_class"] == LICENSE_RESEARCH
    assert tags["track_id"] == "old_track"
    assert tag_sidecar_path(path).exists() is False


def test_write_read_sidecar_roundtrip(tmp_path: Path) -> None:
    path = _write_npz(tmp_path, "clean_track", source="guitarset_fine")
    sidecar = write_tags(
        path,
        {
            "license_class": LICENSE_CLEAN,
            "domain": "mic",
            "performance_id": "perf-1",
            "sr": 22050,
            "feature_version": "test-v9",
        },
    )
    assert sidecar == tag_sidecar_path(path)
    assert sidecar.exists()
    tags = read_tags(path)
    assert tags["license_class"] == LICENSE_CLEAN
    assert tags["domain"] == "mic"
    assert tags["performance_id"] == "perf-1"
    assert tags["sr"] == 22050
    assert tags["feature_version"] == "test-v9"


def test_npz_tag_keys_override_defaults(tmp_path: Path) -> None:
    path = _write_npz(
        tmp_path,
        "embedded",
        source="rwc_fine",
        tag_keys={"license_class": "clean", "domain": "demucs_bed", "performance_id": "p2"},
    )
    tags = read_tags(path)
    assert tags["license_class"] == LICENSE_CLEAN
    assert tags["domain"] == "demucs_bed"
    assert tags["performance_id"] == "p2"


def test_invalid_license_class_fails_loudly(tmp_path: Path) -> None:
    path = _write_npz(tmp_path, "bad", source="guitarset_fine")
    with pytest.raises(ValueError, match="license_class"):
        write_tags(path, {"license_class": "maybe"})


def test_invalid_domain_fails_loudly(tmp_path: Path) -> None:
    path = _write_npz(tmp_path, "bad_domain", source="guitarset_fine")
    with pytest.raises(ValueError, match="domain"):
        write_tags(path, {"domain": "concert_hall"})


def test_backfill_writes_and_skips_existing(tmp_path: Path) -> None:
    _write_npz(tmp_path, "a", source="guitarset_fine")
    _write_npz(tmp_path, "b", source="rwc_fine")
    written = backfill_tags(tmp_path)
    assert len(written) == 2
    assert all(path.exists() for path in written)

    # Second run without force writes nothing.
    assert backfill_tags(tmp_path) == []
    # force rewrites both.
    assert len(backfill_tags(tmp_path, force=True)) == 2


def test_dry_run_does_not_write(tmp_path: Path) -> None:
    path = _write_npz(tmp_path, "dry", source="guitarset_fine")
    planned = backfill_tags(tmp_path, dry_run=True)
    assert planned == [tag_sidecar_path(path)]
    assert not tag_sidecar_path(path).exists()


def test_clean_only_loader_excludes_research_sources(tmp_path: Path) -> None:
    from scripts.chord_data_v2 import load_dataset_dir_170

    _write_npz(tmp_path, "guitarset_track", source="guitarset_fine")
    _write_npz(tmp_path, "rwc_track", source="rwc_fine")
    _write_npz(tmp_path, "idmt_track", source="idmt_smt_guitar_fine")
    _write_npz(tmp_path, "synth_track", source="synthetic_guitar")
    _write_npz(tmp_path, "btc_track", source="pseudo_btc")
    _write_npz(tmp_path, "youtube_track", source="youtube_crawl")

    clean = load_dataset_dir_170(tmp_path, license_class=LICENSE_CLEAN)
    assert set(clean["track_ids"]) == {"guitarset_track"}
    assert clean["labels170"].shape == (3,)

    research = load_dataset_dir_170(tmp_path, license_class=LICENSE_RESEARCH)
    assert set(research["track_ids"]) == {
        "rwc_track",
        "idmt_track",
        "synth_track",
        "btc_track",
        "youtube_track",
    }

    everything = load_dataset_dir_170(tmp_path)
    assert set(everything["track_ids"]) == {
        "guitarset_track",
        "rwc_track",
        "idmt_track",
        "synth_track",
        "btc_track",
        "youtube_track",
    }


def test_sidecar_can_promote_or_demote_a_track(tmp_path: Path) -> None:
    from scripts.chord_data_v2 import load_dataset_dir_170

    promoted = _write_npz(tmp_path, "promoted", source="rwc_fine")
    write_tags(promoted, {"license_class": LICENSE_CLEAN, "domain": "full_mix"})
    demoted = _write_npz(tmp_path, "demoted", source="guitarset_fine")
    write_tags(demoted, {"license_class": LICENSE_RESEARCH, "domain": "mic"})
    _write_npz(tmp_path, "plain_clean", source="guitarset_fine")

    clean = load_dataset_dir_170(tmp_path, license_class=LICENSE_CLEAN)
    assert set(clean["track_ids"]) == {"plain_clean", "promoted"}


def test_iter_tagged_tracks_filters(tmp_path: Path) -> None:
    _write_npz(tmp_path, "c1", source="guitarset_fine")
    _write_npz(tmp_path, "r1", source="rwc_fine")
    clean = list(iter_tagged_tracks(tmp_path, license_class=LICENSE_CLEAN))
    assert [tags["track_id"] for _, tags in clean] == ["c1"]
    research = list(iter_tagged_tracks(tmp_path, license_class=LICENSE_RESEARCH))
    assert [tags["track_id"] for _, tags in research] == ["r1"]


def test_sidecar_json_is_plain_and_sorted(tmp_path: Path) -> None:
    path = _write_npz(tmp_path, "json_track", source="guitarset_fine")
    sidecar = write_tags(path, {"license_class": LICENSE_CLEAN})
    payload = json.loads(sidecar.read_text(encoding="utf-8"))
    assert payload["license_class"] == LICENSE_CLEAN
    assert list(payload) == sorted(payload)
