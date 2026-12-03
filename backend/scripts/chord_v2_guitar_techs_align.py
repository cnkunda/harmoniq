"""Commit 27 WS7: Guitar-TECHS inter-perspective onset alignment.

Estimates the direct-input vs micamp offset (≤100 ms target) by cross-correlating
onset-strength envelopes. Reports the offset in milliseconds and the normalized
correlation peak per performance.

Usage (from backend/)::

    python scripts/chord_v2_guitar_techs_align.py \
        --out ../docs/audit/amt/chord_v2_guitar_techs_alignment.json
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

RAW = _BACKEND_DIR / "data" / "guitar_techs" / "raw"
SR = 22050
HOP = 256
MAX_OFFSET_S = 0.20


def onset_envelope(path: Path, *, sr: int = SR, hop: int = HOP) -> np.ndarray:
    import librosa

    y, loaded_sr = librosa.load(str(path), sr=sr, mono=True)
    if y.size == 0:
        return np.zeros(0, dtype=np.float32)
    envelope = librosa.onset.onset_strength(y=y, sr=loaded_sr, hop_length=hop)
    return np.asarray(envelope, dtype=np.float32)


def estimate_offset_ms(
    reference: np.ndarray,
    test: np.ndarray,
    *,
    sr: int = SR,
    hop: int = HOP,
    max_offset_s: float = MAX_OFFSET_S,
) -> tuple[float, float]:
    """Return (offset_ms, normalized_peak) where test is shifted vs reference."""
    from scipy.signal import correlate

    if reference.size == 0 or test.size == 0:
        return 0.0, 0.0
    a = (reference - reference.mean()) / (reference.std() + 1e-8)
    b = (test - test.mean()) / (test.std() + 1e-8)
    corr = correlate(a, b, mode="full", method="fft")
    max_lag = int(round(max_offset_s * sr / hop))
    center = len(b) - 1
    lo = max(0, center - max_lag)
    hi = min(len(corr), center + max_lag + 1)
    window = corr[lo:hi]
    best = int(np.argmax(window)) + lo
    lag_frames = best - center
    peak = float(corr[best] / (len(a) + len(b)))
    offset_ms = lag_frames * (hop / sr) * 1000.0
    return round(offset_ms, 3), round(peak, 4)


def discover_pairs() -> list[dict]:
    pairs = []
    for set_dir in sorted(RAW.glob("P*_chords")):
        di_dir = set_dir / "audio" / "directinput"
        mic_dir = set_dir / "audio" / "micamp"
        if not di_dir.is_dir() or not mic_dir.is_dir():
            continue
        for di in sorted(di_dir.glob("directinput_*.wav")):
            name = di.stem[len("directinput_"):]
            mic = mic_dir / f"micamp_{name}.wav"
            if mic.exists():
                pairs.append({
                    "set": set_dir.name,
                    "performance_id": f"{set_dir.name}_{name}",
                    "directinput": str(di.relative_to(_BACKEND_DIR)),
                    "micamp": str(mic.relative_to(_BACKEND_DIR)),
                })
    return pairs


def run(pairs: list[dict] | None = None) -> dict:
    pairs = pairs if pairs is not None else discover_pairs()
    results = []
    for pair in pairs:
        di = _BACKEND_DIR / pair["directinput"]
        mic = _BACKEND_DIR / pair["micamp"]
        ref = onset_envelope(di)
        test = onset_envelope(mic)
        offset_ms, peak = estimate_offset_ms(ref, test)
        results.append({
            **{key: pair[key] for key in ("set", "performance_id", "directinput", "micamp")},
            "offset_ms": offset_ms,
            "abs_offset_ms": abs(offset_ms),
            "peak": peak,
            "within_100ms": abs(offset_ms) <= 100.0,
        })
    offsets = [item["offset_ms"] for item in results]
    abs_offsets = [item["abs_offset_ms"] for item in results]
    return {
        "pairs": len(results),
        "within_100ms": sum(1 for item in results if item["within_100ms"]),
        "offset_ms": {
            "mean": round(float(np.mean(offsets)), 3) if offsets else 0.0,
            "std": round(float(np.std(offsets, ddof=1)), 3) if len(offsets) > 1 else 0.0,
            "min": round(float(np.min(offsets)), 3) if offsets else 0.0,
            "max": round(float(np.max(offsets)), 3) if offsets else 0.0,
            "p95_abs": round(float(np.quantile(abs_offsets, 0.95)), 3) if abs_offsets else 0.0,
        },
        "results": results,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=None)
    args = parser.parse_args(argv)
    result = run()
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(result, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        print(f"wrote {args.out}")
    print(json.dumps({k: result[k] for k in ("pairs", "within_100ms", "offset_ms")}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
