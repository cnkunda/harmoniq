"""Commit 27 WS14: local training-step throughput and GPU-hour projection.

Builds the 96/3 and 128/4 context architectures, runs a few CPU steps on random
data, and reports examples/s plus a projected GPU-hour range with an explicit
speedup assumption. This does not train a model.

Usage (from backend/)::

    python research/chord_v2/train_step_profile.py \
      --out ../docs/audit/amt/chord_v2_train_step_profile.json
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from pathlib import Path

import numpy as np

os.environ.setdefault("CUDA_VISIBLE_DEVICES", "-1")
os.environ.setdefault("TF_USE_LEGACY_KERAS", "1")

_BACKEND_DIR = Path(__file__).resolve().parents[2]
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))


def gpu_hours(total_examples: int, cpu_examples_per_s: float, speedup: float) -> float:
    if cpu_examples_per_s <= 0 or speedup <= 0:
        return float("inf")
    return total_examples / (cpu_examples_per_s * speedup) / 3600.0


def profile_architecture(context: int, blocks: int, *, batch_size: int = 8, steps: int = 3) -> dict:
    import tensorflow as tf
    from scripts.train_chord_170 import build_context_model

    model = build_context_model(
        window=context,
        aux_heads=True,
        inversion_head=True,
        structured_heads=True,
        num_blocks=blocks,
    )
    model.compile(optimizer=tf.keras.optimizers.AdamW(learning_rate=1e-4), loss="categorical_crossentropy")
    rng = np.random.default_rng(0)
    x = rng.normal(0, 0.2, size=(batch_size, context, 144)).astype(np.float32)
    targets = {
        "chord_probs": tf.keras.utils.to_categorical(
            rng.integers(0, 170, size=(batch_size, context)), num_classes=170
        ),
        "bass_probs": tf.keras.utils.to_categorical(
            rng.integers(0, 13, size=(batch_size, context)), num_classes=13
        ),
        "root_probs": tf.keras.utils.to_categorical(
            rng.integers(0, 13, size=(batch_size, context)), num_classes=13
        ),
        "quality_probs": tf.keras.utils.to_categorical(
            rng.integers(0, 15, size=(batch_size, context)), num_classes=15
        ),
        "inversion_probs": tf.keras.utils.to_categorical(
            rng.integers(0, 5, size=(batch_size, context)), num_classes=5
        ),
        "pitch_probs": rng.integers(0, 2, size=(batch_size, context, 12)).astype(np.float32),
    }
    model.train_on_batch(x, targets)
    start = time.perf_counter()
    for _ in range(steps):
        model.train_on_batch(x, targets)
    elapsed = time.perf_counter() - start
    return {
        "context_frames": context,
        "blocks": blocks,
        "batch_size": batch_size,
        "steps": steps,
        "seconds": round(elapsed, 3),
        "seconds_per_step": round(elapsed / steps, 4),
        "examples_per_second": round((steps * batch_size) / elapsed, 2),
        "params": int(model.count_params()),
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=None)
    args = parser.parse_args(argv)
    result = {
        "architectures": [
            profile_architecture(96, 3),
            profile_architecture(128, 4),
        ],
        "gpu_speedup_assumption": {"low": 5.0, "mid": 10.0, "high": 15.0},
        "schedule_examples": {"25_epochs_294k": 25 * 293717, "40_epochs_294k": 40 * 293717},
    }
    for arch in result["architectures"]:
        total = result["schedule_examples"]["25_epochs_294k"]
        arch["projected_gpu_hours_25ep"] = {
            key: round(gpu_hours(total, arch["examples_per_second"], speedup), 2)
            for key, speedup in result["gpu_speedup_assumption"].items()
        }
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(result, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        print(f"wrote {args.out}")
    print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
