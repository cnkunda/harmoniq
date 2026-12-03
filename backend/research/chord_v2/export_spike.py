"""Commit 27 WS10: SavedModel export parity and CPU latency spike.

Exports a loaded Keras checkpoint to SavedModel (Keras 3 ``model.export`` or
``tf.saved_model.save``), reloads it, and compares argmax outputs on a random
batch. Measures CPU latency for 150 contexts (a 4-minute song at 1.6 s windows).

Usage (from backend/)::

    python research/chord_v2/export_spike.py \
      --checkpoint data/chord170/v2_staging/checkpoints/context-s96-b3-s2-ft-synth/best.keras \
      --out ../docs/audit/amt/chord_v2_export_spike.json
"""

from __future__ import annotations

import argparse
import json
import resource
import sys
import time
from pathlib import Path

import numpy as np

_BACKEND_DIR = Path(__file__).resolve().parents[2]
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))


def argmax_parity(a: np.ndarray, b: np.ndarray) -> float:
    a = np.asarray(a)
    b = np.asarray(b)
    if a.shape != b.shape:
        raise ValueError(f"shape mismatch: {a.shape} vs {b.shape}")
    return float(np.mean(np.argmax(a, axis=-1) == np.argmax(b, axis=-1)))


def song_latency_seconds(per_window_seconds: float, windows_per_song: int = 150) -> float:
    return float(per_window_seconds * windows_per_song)


def _extract_chord(output) -> np.ndarray:
    if isinstance(output, dict):
        for key in ("chord_probs", "output_0", "Identity"):
            if key in output:
                return np.asarray(output[key])
        return np.asarray(next(iter(output.values())))
    if isinstance(output, (list, tuple)):
        return np.asarray(output[0])
    return np.asarray(output)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--checkpoint", type=Path, required=True)
    parser.add_argument("--context-frames", type=int, default=96)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--export-dir", type=Path, default=_BACKEND_DIR / "data" / "chord_v2" / "export")
    args = parser.parse_args(argv)

    from scripts.eval_chord_170 import load_model

    result: dict = {"checkpoint": str(args.checkpoint), "context_frames": args.context_frames}
    model = load_model(args.checkpoint)
    input_shape = model.input_shape
    batch = np.random.default_rng(0).normal(0, 0.2, size=(150, args.context_frames, 144)).astype(np.float32)
    start = time.perf_counter()
    original = _extract_chord(model.predict(batch, batch_size=32, verbose=0))
    elapsed = time.perf_counter() - start
    result["keras_predict_seconds_150"] = round(elapsed, 4)
    result["keras_per_window_seconds"] = round(elapsed / 150, 4)
    result["keras_4min_song_seconds"] = round(song_latency_seconds(elapsed / 150), 2)
    result["max_rss_kb"] = int(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss)

    export_dir = args.export_dir / args.checkpoint.parent.name
    try:
        import tensorflow as tf

        export_dir.mkdir(parents=True, exist_ok=True)
        if hasattr(model, "export"):
            model.export(export_dir)
        else:
            tf.saved_model.save(model, export_dir)
        loaded = tf.saved_model.load(export_dir)
        signature = loaded.signatures["serving_default"]
        sample = batch[:2]
        exported = _extract_chord(signature(tf.constant(sample)))
        result["export"] = "ok"
        result["export_dir"] = str(export_dir)
        result["argmax_parity"] = argmax_parity(original[:2], exported)
    except Exception as exc:  # noqa: BLE001 - report the export failure
        result["export"] = "failed"
        result["export_error"] = f"{type(exc).__name__}: {str(exc)[:300]}"

    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(result, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
