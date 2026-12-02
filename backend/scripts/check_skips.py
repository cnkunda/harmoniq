"""Fail CI on an unexplained pytest skip.

Skips are expected for optional ML/audio/model dependencies and for fixtures
that are gitignored (see ``docs/CI.md``). Every accepted reason lives in
``allowed_skips.json`` next to this script; a new reason must be added there
with a justification or the check fails.
"""

from __future__ import annotations

import json
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
DEFAULT_ALLOWLIST = SCRIPT_DIR / "allowed_skips.json"
DEFAULT_JUNIT = Path("pytest-junit.xml")

_IGNORED_SKIP_TYPES = ("pytest.xfail",)


def load_allowlist(path: Path) -> list[re.Pattern[str]]:
    data = json.loads(path.read_text(encoding="utf-8"))
    patterns: list[re.Pattern[str]] = []
    for entry in data.get("allowed", []):
        pattern = entry.get("pattern")
        if not pattern:
            raise ValueError(f"Allowlist entry missing 'pattern': {entry!r}")
        patterns.append(re.compile(pattern))
    return patterns


def iter_skips(junit_path: Path):
    root = ET.parse(junit_path).getroot()
    for testcase in root.iter("testcase"):
        skipped = testcase.find("skipped")
        if skipped is None:
            continue
        if (skipped.get("type") or "") in _IGNORED_SKIP_TYPES:
            continue
        message = " ".join((skipped.get("message") or skipped.text or "").split())
        name = "::".join(
            part
            for part in (
                testcase.get("classname"),
                testcase.get("name"),
            )
            if part
        )
        yield name, message


def main(argv: list[str]) -> int:
    junit_path = Path(argv[1]) if len(argv) > 1 else DEFAULT_JUNIT
    allowlist_path = Path(argv[2]) if len(argv) > 2 else DEFAULT_ALLOWLIST

    if not junit_path.is_file():
        print(f"Skip audit: JUnit report not found at {junit_path}", file=sys.stderr)
        return 1

    patterns = load_allowlist(allowlist_path)
    total = 0
    unexplained: list[tuple[str, str]] = []

    for name, message in iter_skips(junit_path):
        total += 1
        if not any(pattern.search(message) for pattern in patterns):
            unexplained.append((name, message or "<no reason recorded>"))

    allowed = total - len(unexplained)
    print(f"Skip audit: {total} skipped, {allowed} allowed, {len(unexplained)} unexplained")

    if unexplained:
        print(
            "Unexplained test skips. Add each reason to "
            f"{allowlist_path.name} with a justification:",
            file=sys.stderr,
        )
        for name, message in unexplained:
            print(f"  {name}: {message}", file=sys.stderr)
        return 1

    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
