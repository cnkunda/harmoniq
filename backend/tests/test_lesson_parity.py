"""Commit 22: golden parity for the staged lesson builder.

The fixture in ``tests/fixtures/lesson/golden_lesson.json`` was generated from
the pre-refactor builder with the same deterministic stubs. This test fails if
the four-stage split changes the LessonJSON structure or values.
"""

from __future__ import annotations

import json
from pathlib import Path
import sys

import pytest

from app import analyze_audio

sys.path.insert(0, str(Path(__file__).resolve().parent))
from lesson_fixture import build_deterministic_lesson  # noqa: E402

GOLDEN_PATH = Path(__file__).resolve().parent / "fixtures" / "lesson" / "golden_lesson.json"


def test_staged_pipeline_matches_golden_lesson(monkeypatch, tmp_path):
    monkeypatch.chdir(tmp_path)
    lesson = build_deterministic_lesson(analyze_audio, tmp_path, monkeypatch=monkeypatch)
    actual = lesson.model_dump(mode="json")
    expected = json.loads(GOLDEN_PATH.read_text(encoding="utf-8"))
    assert actual == expected
