"""Commit 22: function/file length budget check.

Enforces the budget documented in docs/COMPLEXITY_BUDGET.md:
- A function over ``--max-lines`` (default 400) is a hard failure.
- A function over ``--warn-lines`` (default 120) is a warning only.
- A file over ``--file-warn-lines`` (default 800) is a warning only.

The hard function ceiling prevents a regression back to the original 826-line
``build_lesson_json_from_librosa`` while allowing the deliberate pipeline
stages and the tracked god functions that are scheduled for separate commits.

Usage:
    python scripts/check_function_length.py app
"""

from __future__ import annotations

import argparse
import ast
import sys
from pathlib import Path


def _measure(path: Path) -> list[tuple[int, int, str]]:
    """Return (total_lines, line_number, name) for every function in ``path``."""
    try:
        source = path.read_text(encoding="utf-8")
        tree = ast.parse(source)
    except (OSError, SyntaxError) as exc:
        print(f"skip {path}: {exc}", file=sys.stderr)
        return []
    found: list[tuple[int, int, str]] = []
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            total = node.end_lineno - node.lineno + 1
            found.append((total, node.lineno, node.name))
    return found


def check(paths: list[Path], max_lines: int, warn_lines: int, file_warn_lines: int) -> int:
    violations: list[str] = []
    warnings: list[str] = []
    seen: set[Path] = set()

    for root in paths:
        if root.is_file():
            files = [root]
        else:
            files = sorted(root.rglob("*.py"))
        for path in files:
            if "__pycache__" in path.parts or path in seen:
                continue
            seen.add(path)
            if path.stat().st_size == 0:
                continue
            file_lines = len(path.read_text(encoding="utf-8").splitlines())
            if file_lines > file_warn_lines:
                warnings.append(f"{path}: file is {file_lines} lines (> {file_warn_lines})")
            for total, lineno, name in _measure(path):
                label = f"{path}:{lineno} {name} is {total} lines"
                if total > max_lines:
                    violations.append(f"{label} (> {max_lines})")
                elif total > warn_lines:
                    warnings.append(f"{label} (> {warn_lines})")

    if warnings:
        print(f"{len(warnings)} length warning(s) (function budget {warn_lines} lines):")
        for item in warnings:
            print(f"  warn  {item}")
    if violations:
        print(f"{len(violations)} budget violation(s) (hard limit {max_lines} lines):")
        for item in violations:
            print(f"  FAIL  {item}")
        return 1
    print("Function-length budget: OK")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("paths", nargs="*", default=["app"], help="Files or directories to scan")
    parser.add_argument("--max-lines", type=int, default=400, help="Hard per-function limit")
    parser.add_argument("--warn-lines", type=int, default=120, help="Per-function warning threshold")
    parser.add_argument("--file-warn-lines", type=int, default=800, help="Per-file warning threshold")
    args = parser.parse_args(argv)
    paths = [Path(p) for p in (args.paths or ["app"])]
    return check(paths, args.max_lines, args.warn_lines, args.file_warn_lines)


if __name__ == "__main__":
    raise SystemExit(main())
