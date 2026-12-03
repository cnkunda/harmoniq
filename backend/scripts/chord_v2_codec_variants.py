"""Commit 27 WS8: codec round-trip feature variants (AAC/Opus/MP3).

Transcodes a stratified audio subset, re-extracts the production CQT, and
reports feature deltas vs the original. Assets are derived features/audio only;
no commercial audio is uploaded.

Usage (from backend/)::

    python scripts/chord_v2_codec_variants.py --per-source 2 \
        --out ../docs/audit/amt/chord_v2_codec_variants.json
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

import numpy as np

_BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

DATA_ROOT = _BACKEND_DIR / "data"
WORK_ROOT = _BACKEND_DIR / "data" / "chord_v2" / "codec_variants"
TARGET_SR = 44100
NUM_BINS = 144
BINS_PER_OCTAVE = 24
HOP_SEC = 0.1

VARIANTS = {
    "aac_128k": ["-c:a", "aac", "-b:a", "128k", ".m4a"],
    "opus_96k": ["-c:a", "libopus", "-b:a", "96k", ".opus"],
    "mp3_128k": ["-c:a", "libmp3lame", "-b:a", "128k", ".mp3"],
}


def _audio_paths(source: str, limit: int) -> list[Path]:
    if source == "guitarset":
        paths = sorted((DATA_ROOT / "guitarset" / "raw" / "audio_mono-mix").glob("*_mix.wav"))
    elif source == "egset12":
        paths = sorted((DATA_ROOT / "egset12" / "raw").glob("*.wav"))
    elif source == "idmt_smt_guitar":
        paths = sorted((DATA_ROOT / "idmt_smt_guitar" / "raw" / "audio" / "dataset4").rglob("audio/*.wav"))
    elif source == "rwc":
        paths = sorted((DATA_ROOT / "rwc" / "raw" / "audio" / "RWC-P").glob("*.wav"))
    else:
        raise ValueError(f"unknown source: {source}")
    return paths[:limit]


def features_for(path: Path) -> np.ndarray:
    import librosa

    y, sr = librosa.load(str(path), sr=TARGET_SR, mono=True, duration=30.0)
    hop = int(sr * HOP_SEC)
    cqt = np.abs(librosa.cqt(y=y, sr=sr, hop_length=hop, n_bins=NUM_BINS,
                             bins_per_octave=BINS_PER_OCTAVE)).T.astype(np.float32)
    norms = cqt.sum(axis=1, keepdims=True).clip(1e-8, None)
    return (cqt / norms).astype(np.float32)


def make_variant(source: Path, out: Path, codec: str) -> Path:
    args = VARIANTS[codec]
    suffix = args[-1]
    out = out.with_suffix(suffix)
    out.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-i", str(source), *args[:-1], str(out)],
        check=True,
        capture_output=True,
    )
    return out


def compare_features(original: np.ndarray, variant: np.ndarray) -> dict:
    n = min(len(original), len(variant))
    if n == 0:
        return {"frames": 0, "max_abs_diff": 0.0, "mean_abs_diff": 0.0, "cosine": 0.0}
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


def run(per_source: int) -> dict:
    results = []
    for source in ("guitarset", "egset12", "idmt_smt_guitar", "rwc"):
        for path in _audio_paths(source, per_source):
            original = features_for(path)
            for codec in VARIANTS:
                out_base = WORK_ROOT / source / f"{path.stem}_{codec}"
                variant_path = make_variant(path, out_base, codec)
                variant = features_for(variant_path)
                results.append({
                    "source": source,
                    "file": str(path.relative_to(_BACKEND_DIR)) if path.is_relative_to(_BACKEND_DIR) else str(path),
                    "codec": codec,
                    **compare_features(original, variant),
                })
    by_codec: dict[str, list[dict]] = {}
    for item in results:
        by_codec.setdefault(item["codec"], []).append(item)
    summary = {
        codec: {
            "files": len(items),
            "mean_abs_diff": round(float(np.mean([i["mean_abs_diff"] for i in items])), 6),
            "max_abs_diff": round(float(np.max([i["max_abs_diff"] for i in items])), 6),
            "mean_cosine": round(float(np.mean([i["cosine"] for i in items])), 6),
        }
        for codec, items in by_codec.items()
    }
    return {"per_source": per_source, "summary": summary, "results": results}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--per-source", type=int, default=2)
    parser.add_argument("--out", type=Path, default=None)
    args = parser.parse_args(argv)
    result = run(args.per_source)
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(result, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        print(f"wrote {args.out}")
    print(json.dumps(result["summary"], indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
