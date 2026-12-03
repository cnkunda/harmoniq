"""Tests for Commit 27 WS8 Demucs-variant helpers."""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import soundfile as sf

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from scripts.chord_v2_demucs_variants import compare_features, sum_harmonic_bed  # noqa: E402


def test_sum_harmonic_bed(tmp_path: Path) -> None:
    sr = 8000
    for index, stem in enumerate(("bass", "guitar", "piano", "other")):
        sf.write(tmp_path / f"{stem}.wav", np.full(100, 0.1 * (index + 1), dtype=np.float32), sr)
    bed, out_sr = sum_harmonic_bed(tmp_path)
    assert out_sr == sr
    assert bed.shape == (100,)
    assert np.allclose(bed, 1.0, atol=1e-3)


def test_compare_features_identical() -> None:
    a = np.full((5, 144), 0.2, dtype=np.float32)
    result = compare_features(a, a.copy())
    assert result["max_abs_diff"] == 0.0
    assert abs(result["cosine"] - 1.0) < 1e-6
