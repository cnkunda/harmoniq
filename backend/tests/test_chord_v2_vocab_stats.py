"""Tests for Commit 27 WS3 raw-label histogram and representability stats."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np

_BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from scripts.chord_v2_vocab_stats import (  # noqa: E402
    build_stats,
    category_of,
    classify_quality,
    parse_raw_label,
    track_support_170,
)


class TestParseRawLabel:
    def test_bare_major(self) -> None:
        parsed = parse_raw_label("C")
        assert parsed["root"] == "C"
        assert parsed["quality"] == ""
        assert parsed["slash"] is False

    def test_colon_quality_and_slash(self) -> None:
        parsed = parse_raw_label("C:maj7/E")
        assert parsed["root"] == "C"
        assert parsed["quality"] == "maj7"
        assert parsed["bass"] == "E"
        assert parsed["slash"] is True

    def test_shorthand_slash(self) -> None:
        parsed = parse_raw_label("D7/C")
        assert parsed["root"] == "D"
        assert parsed["quality"] == "7"
        assert parsed["slash"] is True

    def test_bass_equal_root_is_not_slash(self) -> None:
        parsed = parse_raw_label("C:maj/C")
        assert parsed["slash"] is False

    def test_no_chord(self) -> None:
        for label in ("N", "NC", "X", ""):
            assert parse_raw_label(label)["no_chord"] is True

    def test_harte_interval_set(self) -> None:
        parsed = parse_raw_label("F:(b3,5,b7,11)")
        assert parsed["root"] == "F"
        assert parsed["quality"] == "(b3,5,b7,11)"
        assert parsed["slash"] is False


class TestClassifyQuality:
    def test_exact_170_quality(self) -> None:
        assert classify_quality("maj") == ("exact", "maj")
        assert classify_quality("6") == ("exact", "maj6")
        assert classify_quality("min7b5") == ("exact", "hdim7")
        assert classify_quality("minmaj7") == ("exact", "minmaj7")

    def test_collapsed_quality(self) -> None:
        assert classify_quality("9") == ("collapse", "7")
        assert classify_quality("11") == ("collapse", "7")
        assert classify_quality("maj9") == ("collapse", "maj7")
        assert classify_quality("5") == ("collapse", "maj")
        assert classify_quality("7sus4") == ("collapse", "sus4")
        assert classify_quality("alt7") == ("collapse", "7")

    def test_unrepresentable_quality(self) -> None:
        assert classify_quality("add9") == ("unrepresentable", None)
        assert classify_quality("madd9") == ("unrepresentable", None)
        assert classify_quality("6/9") == ("unrepresentable", None)
        assert classify_quality("(b3,5,b7,11)") == ("collapse", "min7")
        assert classify_quality("(3,6,9)") == ("collapse", "maj6")
        assert classify_quality("(2,6,10)") == ("unrepresentable", None)
        assert classify_quality("(1,5)") == ("collapse", "maj")

    def test_harte_alteration_reduces_to_base(self) -> None:
        assert classify_quality("maj(*3)") == ("collapse", "maj")
        assert classify_quality("7(b9)") == ("collapse", "7")


class TestCategory:
    def test_categories(self) -> None:
        assert category_of("5") == "power"
        assert category_of("add9") == "add9"
        assert category_of("6/9") == "six_nine"
        assert category_of("7sus4") == "sus7"
        assert category_of("alt7") == "altered"
        assert category_of("9") == "extended"
        assert category_of("maj") == "triad"
        assert category_of("min6") == "sixth"
        assert category_of("sus2") == "sus"
        assert category_of("maj7") == "seventh"
        assert category_of("(b3,5,b7,11)") == "interval_set"
        assert category_of("(1,5)") == "power"


class TestBuildStats:
    def _write_lab(self, root: Path, lines: list[str]) -> Path:
        path = root / "annotations" / "test" / "song.lab"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text("\n".join(lines) + "\n", encoding="utf-8")
        return path

    def test_lab_histogram_and_slash(self, tmp_path: Path) -> None:
        self._write_lab(
            tmp_path,
            [
                "0 1 N",
                "1 2 C",
                "2 4 D7/C",
                "4 5 Cadd9",
                "5 6 C6/9",
                "6 7 C5",
                "7 9 C9",
                "9 10 Cmaj7",
            ],
        )
        payload = build_stats(tmp_path)
        source = payload["sources"]["annotations:test"]
        assert source["tracks"] == 1
        assert source["chords"] == 7
        assert source["slash_chords"] == 1
        assert source["slash_seconds"] == 2.0
        assert source["quality"]["add9"]["status"] == "unrepresentable"
        assert source["quality"]["6/9"]["status"] == "unrepresentable"
        assert source["quality"]["5"]["status"] == "collapse"
        assert source["quality"]["5"]["mapped_170"] == "maj"
        assert source["quality"]["9"]["mapped_170"] == "7"
        assert source["quality"]["maj7"]["status"] == "exact"
        # 1 N second is excluded from chord-time denominators.
        assert source["chord_seconds"] == 9.0
        assert source["status_fraction"]["exact"] == round(4.0 / 9.0, 6)
        assert payload["combined"]["chord_seconds"] == 9.0

    def test_interval_set_is_unrepresentable(self, tmp_path: Path) -> None:
        self._write_lab(tmp_path, ["0 2 F:(2,6,10)", "2 3 C"])
        payload = build_stats(tmp_path)
        source = payload["sources"]["annotations:test"]
        assert source["status_seconds"]["unrepresentable"] == 2.0
        assert source["quality"]["(2,6,10)"]["status"] == "unrepresentable"


class TestTrackSupport170:
    def test_sidecar_track_support(self, tmp_path: Path) -> None:
        for name, labels in {
            "a": [0, 0, 1],
            "b": [0, 2],
            "c": [168, 169],
        }.items():
            cqt = tmp_path / "guitarset" / "processed" / "chord170"
            cqt.mkdir(parents=True, exist_ok=True)
            np.savez_compressed(
                cqt / f"{name}.npz",
                labels170=np.asarray(labels, dtype=np.int64),
                track_id=np.bytes_(name),
            )
        support = track_support_170(tmp_path)
        assert support["class_track_support"][0] == 2
        assert support["class_track_support"][1] == 1
        assert support["class_track_support"][2] == 1
        assert support["class_track_support"][168] == 1
        assert support["class_track_support"][169] == 1
        assert support["classes_below_10_tracks"] == [0, 1, 2, 168, 169]

    def test_invalid_npz_is_skipped(self, tmp_path: Path) -> None:
        cqt = tmp_path / "rwc" / "processed" / "chord170"
        cqt.mkdir(parents=True, exist_ok=True)
        (cqt / "broken.npz").write_bytes(b"not an npz")
        support = track_support_170(tmp_path)
        assert support["classes_with_support"] == 0


def test_main_writes_json(tmp_path: Path, monkeypatch) -> None:
    from scripts import chord_v2_vocab_stats as module

    path = tmp_path / "annotations" / "x" / "a.lab"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("0 1 C\n1 2 D7/C\n", encoding="utf-8")
    out = tmp_path / "out.json"
    assert module.main(["--data-root", str(tmp_path), "--out", str(out), "--no-track-support"]) == 0
    payload = json.loads(out.read_text())
    assert "annotations:x" in payload["sources"]
    assert payload["sources"]["annotations:x"]["chords"] == 2
