"""Commit 27 WS6: production-vs-training CQT feature parity.

The production path (``app.chord_inference._extract_features``) and the fine
training extractor (``scripts.extract_fine_windows._cqt_windows``) must produce
identical per-frame CQT features before windowing. This module reconstructs the
fine per-frame features, rebuilds the production 128/64 windows, and reports
max/mean differences and the float16 rounding effect.

Usage (from backend/)::

    python scripts/chord_v2_parity.py --audio data/guitarset/raw/audio_mono-mix/00_BN1-129-Eb_comp_mix.wav
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np

_BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from app.chord_inference import _build_windows, _extract_features  # noqa: E402
from app.cqt_constants import (  # noqa: E402
    BINS_PER_OCTAVE,
    CHROMA_BINS,
    HOP_FRAMES,
    HOP_SEC,
    TARGET_SR,
    WINDOW,
)
from scripts.extract_fine_windows import _cqt_windows  # noqa: E402

FINE_WINDOW = 16
FINE_HOP = 16


def recover_fine_frames(windows: np.ndarray) -> np.ndarray:
    """Recover per-frame CQT from non-overlapping fine windows (window=hop=16).

    ``_cqt_windows`` pads 8 frames each side, so window 0 contributes frames
    ``[8:]``, every internal window contributes all 16 frames, and the trailing
    all-zero frames are trimmed.
    """
    windows = np.asarray(windows, dtype=np.float32)
    if windows.ndim != 3 or windows.shape[1] != FINE_WINDOW:
        raise ValueError("expected [N, 16, bins] fine windows")
    if windows.shape[0] == 0:
        return np.zeros((0, windows.shape[2]), dtype=np.float32)
    parts = [windows[0, FINE_WINDOW // 2:]]
    if windows.shape[0] > 1:
        parts.append(windows[1:].reshape(-1, windows.shape[2]))
    frames = np.concatenate(parts, axis=0)
    nonzero = np.any(frames != 0.0, axis=1)
    if nonzero.any():
        last = int(np.where(nonzero)[0][-1]) + 1
        frames = frames[:last]
    return frames.astype(np.float32)


def compare_audio(audio: Path | str) -> dict:
    """Compare production and training features for one audio file."""
    import librosa

    audio = Path(audio)
    y, sr = librosa.load(str(audio), sr=TARGET_SR, mono=True)
    fine_windows, _ = _cqt_windows(audio, FINE_WINDOW, FINE_HOP)
    fine_frames = recover_fine_frames(fine_windows)
    production_windows, _ = _extract_features(y, sr)
    rebuilt_windows = _build_windows(fine_frames)

    n = min(len(production_windows), len(rebuilt_windows))
    if n == 0:
        return {"audio": str(audio), "status": "empty"}
    diff = np.abs(production_windows[:n] - rebuilt_windows[:n])
    f16 = rebuilt_windows[:n].astype(np.float16).astype(np.float32)
    diff16 = np.abs(production_windows[:n] - f16)
    return {
        "audio": str(audio),
        "status": "ok",
        "sr": int(sr),
        "hop_frames": HOP_FRAMES,
        "hop_sec": HOP_SEC,
        "window": WINDOW,
        "n_bins": CHROMA_BINS,
        "bins_per_octave": BINS_PER_OCTAVE,
        "production_windows": int(len(production_windows)),
        "rebuilt_windows": int(len(rebuilt_windows)),
        "compared_windows": int(n),
        "max_abs_diff": float(diff.max()),
        "mean_abs_diff": float(diff.mean()),
        "float16_max_abs_diff": float(diff16.max()),
        "float16_mean_abs_diff": float(diff16.mean()),
        "allclose_1e-5": bool(np.allclose(production_windows[:n], rebuilt_windows[:n], atol=1e-5)),
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--audio", type=Path, action="append", required=True)
    parser.add_argument("--out", type=Path, default=None)
    args = parser.parse_args(argv)
    results = [compare_audio(path) for path in args.audio]
    payload = {"results": results}
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(payload, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        print(f"wrote {args.out}")
    for result in results:
        if result.get("status") != "ok":
            print(f"{result['audio']}: {result.get('status')}")
            continue
        print(
            f"{Path(result['audio']).name}: max={result['max_abs_diff']:.3e} "
            f"mean={result['mean_abs_diff']:.3e} f16max={result['float16_max_abs_diff']:.3e} "
            f"allclose={result['allclose_1e-5']}"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
