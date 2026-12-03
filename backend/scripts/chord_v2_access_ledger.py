"""Commit 27 WS4: append-only access ledger for locked-test evaluations.

The locked test may only be touched through this module. It refuses to run when
the git tree is dirty and appends one JSON object per evaluation with enough
provenance to reproduce the decision:

    timestamp, git_sha, model_sha256, caller, purpose, dataset_sha256, metrics

The ledger is append-only JSONL. There is no update/delete API in this module.
"""

from __future__ import annotations

import hashlib
import json
import subprocess
from datetime import datetime, timezone
from pathlib import Path

DEFAULT_LEDGER = Path(__file__).resolve().parent.parent.parent / "docs" / "chord" / "v2" / "locked_test_access_ledger.jsonl"


def _git(args: list[str], repo: Path) -> str:
    result = subprocess.run(
        ["git", *args],
        cwd=repo,
        check=True,
        capture_output=True,
        text=True,
    )
    return result.stdout.strip()


def git_sha(repo: Path | str) -> str:
    """Return the current commit SHA."""
    return _git(["rev-parse", "HEAD"], Path(repo))


def git_is_dirty(repo: Path | str) -> bool:
    """True when tracked or untracked files differ from HEAD."""
    return bool(_git(["status", "--porcelain"], Path(repo)))


def sha256_file(path: Path | str) -> str:
    """SHA-256 of a file."""
    digest = hashlib.sha256()
    with Path(path).open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def append_evaluation(
    *,
    ledger: Path | str = DEFAULT_LEDGER,
    repo: Path | str | None = None,
    model_path: Path | str,
    dataset_sha256: str,
    caller: str,
    purpose: str,
    metrics: dict | None = None,
    require_clean: bool = True,
    timestamp: str | None = None,
) -> dict:
    """Append one locked-test evaluation entry and return it.

    Raises ``RuntimeError`` when ``require_clean`` is true and the tree is dirty,
    or when the ledger already contains an entry with the same
    ``model_sha256 + dataset_sha256 + purpose`` (idempotence guard).
    """
    repo_path = Path(repo) if repo is not None else Path(__file__).resolve().parents[2]
    if require_clean and git_is_dirty(repo_path):
        raise RuntimeError(
            "Refusing a locked-test evaluation on a dirty git tree. "
            "Commit or stash changes first."
        )
    if not caller or not purpose:
        raise ValueError("caller and purpose are required")
    model_sha = sha256_file(model_path)
    entry = {
        "timestamp": timestamp or datetime.now(timezone.utc).isoformat(),
        "git_sha": git_sha(repo_path),
        "model_sha256": model_sha,
        "dataset_sha256": dataset_sha256,
        "caller": caller,
        "purpose": purpose,
        "metrics": metrics or {},
    }
    ledger_path = Path(ledger)
    ledger_path.parent.mkdir(parents=True, exist_ok=True)
    for existing in read_ledger(ledger_path):
        if (
            existing.get("model_sha256") == model_sha
            and existing.get("dataset_sha256") == dataset_sha256
            and existing.get("purpose") == purpose
        ):
            raise RuntimeError(
                "Identical locked-test evaluation already recorded; "
                "use a new purpose or model hash for a new evaluation."
            )
    with ledger_path.open("a", encoding="utf-8") as handle:
        handle.write(json.dumps(entry, sort_keys=True) + "\n")
    return entry


def read_ledger(ledger: Path | str = DEFAULT_LEDGER) -> list[dict]:
    """Read all ledger entries; malformed lines fail loudly."""
    path = Path(ledger)
    if not path.exists():
        return []
    entries: list[dict] = []
    for line_number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        if not line.strip():
            continue
        try:
            entries.append(json.loads(line))
        except json.JSONDecodeError as exc:
            raise ValueError(f"{path}:{line_number}: malformed ledger JSON") from exc
    return entries
