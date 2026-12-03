"""Tests for Commit 27 WS6 production/training CQT parity."""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

_BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from scripts.chord_v2_parity import compare_audio, recover_fine_frames  # noqa: E402


def _sine_wav(path: Path, seconds: float = 5.0, sr: int = 44100) -> None:
    import soundfile as sf

    t = np.arange(int(seconds * sr), dtype=np.float32) / sr
    y = 0.2 * np.sin(2 * np.pi * 440.0 * t).astype(np.float32)
    sf.write(path, y, sr)


def test_production_and_training_features_match(tmp_path: Path) -> None:
    audio = tmp_path / "sine.wav"
    _sine_wav(audio)
    result = compare_audio(audio)
    assert result["status"] == "ok"
    assert result["sr"] == 44100
    assert result["n_bins"] == 144
    assert result["bins_per_octave"] == 24
    assert result["window"] == 128
    assert result["hop_frames"] == 64
    assert result["compared_windows"] > 0
    assert result["max_abs_diff"] < 1e-4
    assert result["float16_max_abs_diff"] < 1e-2


def test_recover_fine_frames_trims_trailing_padding() -> None:
    # window=hop=16, half-pad=8. Three windows: [zeros(8)+f0..7],
    # [f8..23], [f24..31 + zeros(8)].
    windows = np.zeros((3, 16, 4), dtype=np.float32)
    windows[0, 8:] = 1.0
    windows[1] = 2.0
    windows[2, :8] = 3.0
    frames = recover_fine_frames(windows)
    assert frames.shape == (32, 4)
    assert np.all(frames[:8] == 1.0)
    assert np.all(frames[8:24] == 2.0)
    assert np.all(frames[24:] == 3.0)


def test_empty_windows_return_empty_frames() -> None:
    frames = recover_fine_frames(np.zeros((0, 16, 4), dtype=np.float32))
    assert frames.shape == (0, 4)
