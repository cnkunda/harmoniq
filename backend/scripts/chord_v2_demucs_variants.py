"""Commit 27 WS8: Demucs harmonic-bed feature variants (local pilot).

Runs ``htdemucs_6s`` on a small stratified pilot, sums the harmonic stems
(bass + guitar + piano + other), re-extracts the production CQT, and reports the
delta vs the original. This is a pilot for the Commit 28 domain arm; the full
subset is capped by the measured ~0.15×RT Demucs throughput.

Usage (from backend/)::

    python scripts/chord_v2_demucs_variants.py --clips 3 \
        --out ../docs/audit/amt/chord_v2_demucs_variants.json
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
import time
from pathlib import Path

import numpy as np

_BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

DATA_ROOT = _BACKEND_DIR / "data"
WORK_ROOT = _BACKEND_DIR / "data" / "chord_v2" / "demucs_variants"
TARGET_SR = 44100
NUM_BINS = 144
BINS_PER_OCTAVE = 24
HOP_SEC = 0.1
HARMONIC_STEMS = ("bass", "guitar", "piano", "other")


def features_from_array(y: np.ndarray, sr: int) -> np.ndarray:
    import librosa

    hop = int(sr * HOP_SEC)
    cqt = np.abs(librosa.cqt(y=y, sr=sr, hop_length=hop, n_bins=NUM_BINS,
                             bins_per_octave=BINS_PER_OCTAVE)).T.astype(np.float32)
    norms = cqt.sum(axis=1, keepdims=True).clip(1e-8, None)
    return (cqt / norms).astype(np.float32)


def features_for(path: Path, duration: float = 30.0) -> tuple[np.ndarray, np.ndarray, int]:
    import librosa

    y, sr = librosa.load(str(path), sr=TARGET_SR, mono=True, duration=duration)
    return features_from_array(y, sr), y, sr


def write_clip(source: Path, out: Path, duration: float = 30.0) -> Path:
    import soundfile as sf

    import librosa

    y, sr = librosa.load(str(source), sr=TARGET_SR, mono=True, duration=duration)
    out.parent.mkdir(parents=True, exist_ok=True)
    sf.write(out, y, sr)
    return out


def run_demucs(clip: Path, out_root: Path) -> Path:
    subprocess.run(
        [
            str(_BACKEND_DIR / ".venv-wsl" / "bin" / "demucs"),
            "-n", "htdemucs_6s", "-d", "cpu", "--segment", "7",
            "--out", str(out_root), str(clip),
        ],
        check=True,
        capture_output=True,
    )
    return out_root / "htdemucs_6s" / clip.stem


def sum_harmonic_bed(stem_dir: Path) -> tuple[np.ndarray, int]:
    import soundfile as sf

    arrays = []
    sr = None
    for stem in HARMONIC_STEMS:
        path = stem_dir / f"{stem}.wav"
        y, stem_sr = sf.read(path, always_2d=False)
        if y.ndim > 1:
            y = y.mean(axis=1)
        if sr is None:
            sr = stem_sr
        arrays.append(y)
    length = min(len(y) for y in arrays)
    return np.sum([y[:length] for y in arrays], axis=0), sr


def compare_features(original: np.ndarray, variant: np.ndarray) -> dict:
    n = min(len(original), len(variant))
    a = original[:n]
    b = variant[:n]
    diff = np.abs(a - b)
    cosine = float(np.mean(np.sum(a * b, axis=1) / (np.linalg.norm(a, axis=1) * np.linalg.norm(b, axis=1) + 1e-8)))
    return {
        "frames": int(n),
        "max_abs_diff": float(diff.max()),
        "mean_abs_diff": float(diff.mean()),
        "cosine": cosine,
    }


def _select_sources(limit: int) -> list[tuple[str, Path]]:
    choices = [
        ("guitarset", sorted((DATA_ROOT / "guitarset" / "raw" / "audio_mono-mix").glob("*_mix.wav"))[0]),
        ("egset12", sorted((DATA_ROOT / "egset12" / "raw").glob("*.wav"))[0]),
        ("rwc", sorted((DATA_ROOT / "rwc" / "raw" / "audio" / "RWC-P").glob("*.wav"))[0]),
    ]
    return choices[:limit]


def run(clips: int = 3) -> dict:
    results = []
    for source, path in _select_sources(clips):
        clip = write_clip(path, WORK_ROOT / "clips" / f"{source}_{path.stem}.wav")
        original, _, _ = features_for(clip)
        start = time.perf_counter()
        stem_dir = run_demucs(clip, WORK_ROOT / "stems")
        elapsed = time.perf_counter() - start
        bed, sr = sum_harmonic_bed(stem_dir)
        variant = features_from_array(bed, sr)
        results.append({
            "source": source,
            "file": str(path.relative_to(_BACKEND_DIR)) if path.is_relative_to(_BACKEND_DIR) else str(path),
            "demucs_seconds": round(elapsed, 2),
            "audio_seconds": round(len(bed) / sr, 2),
            "realtime_factor": round((len(bed) / sr) / elapsed, 4) if elapsed > 0 else 0.0,
            **compare_features(original, variant),
        })
    return {"clips": len(results), "results": results}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--clips", type=int, default=3)
    parser.add_argument("--out", type=Path, default=None)
    args = parser.parse_args(argv)
    result = run(args.clips)
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(result, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        print(f"wrote {args.out}")
    print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
