"""Tests for Commit 27 WS4 append-only locked-test access ledger."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest

_BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from scripts import chord_v2_access_ledger as ledger  # noqa: E402


@pytest.fixture()
def model_file(tmp_path: Path) -> Path:
    path = tmp_path / "best.keras"
    path.write_bytes(b"model-bytes")
    return path


def _no_git(monkeypatch, *, dirty: bool = False, sha: str = "abc123") -> None:
    monkeypatch.setattr(ledger, "git_is_dirty", lambda repo: dirty)
    monkeypatch.setattr(ledger, "git_sha", lambda repo: sha)


def test_append_and_read(tmp_path: Path, model_file: Path, monkeypatch) -> None:
    _no_git(monkeypatch)
    path = tmp_path / "ledger.jsonl"
    entry = ledger.append_evaluation(
        ledger=path,
        repo=tmp_path,
        model_path=model_file,
        dataset_sha256="d" * 64,
        caller="pytest",
        purpose="smoke",
        metrics={"exact": 0.5},
    )
    assert entry["git_sha"] == "abc123"
    assert entry["purpose"] == "smoke"
    assert ledger.read_ledger(path) == [entry]


def test_dirty_tree_refused(tmp_path: Path, model_file: Path, monkeypatch) -> None:
    _no_git(monkeypatch, dirty=True)
    with pytest.raises(RuntimeError, match="dirty"):
        ledger.append_evaluation(
            ledger=tmp_path / "ledger.jsonl",
            repo=tmp_path,
            model_path=model_file,
            dataset_sha256="d" * 64,
            caller="pytest",
            purpose="dirty",
        )
    assert not (tmp_path / "ledger.jsonl").exists()


def test_duplicate_evaluation_refused(tmp_path: Path, model_file: Path, monkeypatch) -> None:
    _no_git(monkeypatch)
    path = tmp_path / "ledger.jsonl"
    kwargs = dict(
        ledger=path,
        repo=tmp_path,
        model_path=model_file,
        dataset_sha256="d" * 64,
        caller="pytest",
        purpose="release-candidate",
    )
    ledger.append_evaluation(**kwargs)
    with pytest.raises(RuntimeError, match="already recorded"):
        ledger.append_evaluation(**kwargs)


def test_malformed_ledger_fails_loudly(tmp_path: Path) -> None:
    path = tmp_path / "ledger.jsonl"
    path.write_text("{not json}\n", encoding="utf-8")
    with pytest.raises(ValueError, match="malformed"):
        ledger.read_ledger(path)


def test_missing_model_file_fails(tmp_path: Path, monkeypatch) -> None:
    _no_git(monkeypatch)
    with pytest.raises(FileNotFoundError):
        ledger.append_evaluation(
            ledger=tmp_path / "ledger.jsonl",
            repo=tmp_path,
            model_path=tmp_path / "missing.keras",
            dataset_sha256="d" * 64,
            caller="pytest",
            purpose="missing",
        )


def test_ledger_is_append_only_jsonl(tmp_path: Path, model_file: Path, monkeypatch) -> None:
    _no_git(monkeypatch)
    path = tmp_path / "ledger.jsonl"
    for purpose in ("one", "two"):
        ledger.append_evaluation(
            ledger=path,
            repo=tmp_path,
            model_path=model_file,
            dataset_sha256="d" * 64,
            caller="pytest",
            purpose=purpose,
        )
    lines = path.read_text(encoding="utf-8").splitlines()
    assert len(lines) == 2
    assert [json.loads(line)["purpose"] for line in lines] == ["one", "two"]
