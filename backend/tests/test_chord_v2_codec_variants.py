"""Tests for Commit 27 WS8 codec-variant comparisons."""

from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from scripts.chord_v2_codec_variants import compare_features, make_variant  # noqa: E402


def test_compare_features_identical() -> None:
    a = np.full((10, 144), 0.1, dtype=np.float32)
    result = compare_features(a, a.copy())
    assert result["frames"] == 10
    assert result["max_abs_diff"] == 0.0
    assert abs(result["cosine"] - 1.0) < 1e-6


def test_compare_features_handles_length_mismatch() -> None:
    a = np.ones((10, 144), dtype=np.float32)
    b = np.ones((7, 144), dtype=np.float32) * 0.5
    result = compare_features(a, b)
    assert result["frames"] == 7
    assert result["max_abs_diff"] == 0.5


def test_make_aac_variant(tmp_path: Path) -> None:
    import soundfile as sf

    if shutil.which("ffmpeg") is None:
        return
    src = tmp_path / "tone.wav"
    sr = 44100
    t = np.arange(sr, dtype=np.float32) / sr
    sf.write(src, 0.2 * np.sin(2 * np.pi * 440 * t), sr)
    out = make_variant(src, tmp_path / "tone", "aac_128k")
    assert out.exists()
    assert out.suffix == ".m4a"
