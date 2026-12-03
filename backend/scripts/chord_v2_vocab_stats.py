"""WS3: raw chord-label histogram and 170-vocabulary representability stats.

Scans the *raw* annotations under ``data/`` (GuitarSet JAMS, RWC-P and IDMT
CSVs, Isophonics/Billboard/JAAH ``.lab``) plus the MIDI-derived chord timelines
for Guitar-TECHS / EGSet12. Collapses nothing before counting: every raw
quality, extension, slash bass, and Harte interval-set label is classified as

- ``exact``: maps 1:1 to a 170 quality,
- ``collapse``: maps to a coarser 170 quality (9/11/13, altered dominants,
  power 5, 7sus4), losing information,
- ``unrepresentable``: add9, 6/9, interval sets, or anything without a 170
  label,
- ``no_chord``: N / X.

Usage (from backend/)::

    python scripts/chord_v2_vocab_stats.py --out ../docs/audit/amt/chord_v2_vocab_stats.json

No network, no audio decode; safe to run repeatedly.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from pathlib import Path

_BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from app.chord_labels import pitch_class_from_name  # noqa: E402
from app.chord_vocab_170 import QUALITIES_14, QUALITY_INTERVALS_170  # noqa: E402

DATA_ROOT = _BACKEND_DIR / "data"
DEFAULT_OUT = _BACKEND_DIR.parent / "docs" / "audit" / "amt" / "chord_v2_vocab_stats.json"

EXACT_170 = {
    "maj", "min", "dim", "aug", "min6", "maj6", "6", "min7", "maj7", "7",
    "dim7", "hdim7", "min7b5", "minmaj7", "sus2", "sus4",
}
EXACT_ALIASES = {
    "": "maj", "major": "maj", "M": "maj", "m": "min", "minor": "min",
    "m7": "min7", "m6": "min6", "mmaj7": "minmaj7", "m7b5": "hdim7",
    "min75b": "hdim7", "M7": "maj7",
}
COLLAPSE_ALIASES = {
    "dom7": "7", "79": "7", "79b": "7", "75b": "7", "713": "7", "913": "7",
    "7113": "7", "1113": "7", "7913": "7", "maj79": "maj7", "min79": "min7",
    "sus9": "sus4",
}
STRUCTURAL_LABELS = {
    "verse", "refrain", "bridge", "chorus", "intro", "outro", "break",
    "interlude", "coda", "tag", "instrumental", "instrumental_solo", "solo",
    "pre-chorus", "prechorus", "silence", "n.c.",
}
_DEGREE_SEMITONES = {
    "1": 0, "2": 2, "3": 4, "4": 5, "5": 7, "6": 9, "7": 11, "8": 12,
    "9": 14, "11": 17, "13": 21,
}
COLLAPSE_170 = {
    "9": "7", "11": "7", "13": "7", "maj9": "maj7", "min9": "min7",
    "7#9": "7", "7b9": "7", "7#5": "7", "7b5": "7", "alt7": "7",
    "7sus4": "sus4", "5": "maj", "sus9": "sus4", "maj79": "maj7",
    "min79": "min7", "maj11": "maj7", "min11": "min7", "maj13": "maj7",
    "min13": "min7",
}
UNREPRESENTABLE_PREFIXES = ("add", "madd", "6/9", "69", "9/6")


@dataclass
class SourceStats:
    tracks: set[str] = field(default_factory=set)
    chords: int = 0
    seconds: float = 0.0
    no_chord_seconds: float = 0.0
    structural_seconds: float = 0.0
    slash_chords: int = 0
    slash_seconds: float = 0.0
    status_seconds: Counter = field(default_factory=Counter)
    quality_seconds: Counter = field(default_factory=Counter)
    quality_chords: Counter = field(default_factory=Counter)
    quality_tracks: defaultdict = field(default_factory=lambda: defaultdict(set))
    category_seconds: Counter = field(default_factory=Counter)
    derived: bool = False

    def add(self, track: str, start: float, end: float, raw: str) -> None:
        duration = max(0.0, float(end) - float(start))
        if duration <= 0:
            return
        self.tracks.add(track)
        self.seconds += duration
        if _is_structural(raw):
            self.structural_seconds += duration
            self.status_seconds["structural_annotation"] += duration
            return
        parsed = parse_raw_label(raw)
        if parsed["no_chord"]:
            self.no_chord_seconds += duration
            self.status_seconds["no_chord"] += duration
            return
        self.chords += 1
        quality = parsed["quality"]
        status, mapped = classify_quality(quality)
        self.status_seconds[status] += duration
        self.quality_seconds[quality] += duration
        self.quality_chords[quality] += 1
        self.quality_tracks[quality].add(track)
        self.category_seconds[category_of(quality)] += duration
        if parsed["slash"]:
            self.slash_chords += 1
            self.slash_seconds += duration
        if status == "exact":
            assert mapped in QUALITIES_14

    def to_dict(self) -> dict:
        chord_seconds = self.seconds - self.no_chord_seconds - self.structural_seconds
        denom = chord_seconds if chord_seconds > 0 else 0.0
        quality = {}
        for q in sorted(self.quality_seconds, key=lambda k: (-self.quality_seconds[k], k)):
            status, mapped = classify_quality(q)
            quality[q] = {
                "seconds": round(self.quality_seconds[q], 3),
                "chords": self.quality_chords[q],
                "tracks": len(self.quality_tracks[q]),
                "status": status,
                "mapped_170": mapped,
                "category": category_of(q),
                "fraction_of_chord_time": round(self.quality_seconds[q] / denom, 6) if denom else 0.0,
            }
        return {
            "tracks": len(self.tracks),
            "chords": self.chords,
            "seconds": round(self.seconds, 3),
            "chord_seconds": round(chord_seconds, 3),
            "no_chord_seconds": round(self.no_chord_seconds, 3),
            "structural_annotation_seconds": round(self.structural_seconds, 3),
            "slash_chords": self.slash_chords,
            "slash_seconds": round(self.slash_seconds, 3),
            "slash_fraction_of_chord_time": round(self.slash_seconds / denom, 6) if denom else 0.0,
            "status_seconds": {k: round(v, 3) for k, v in self.status_seconds.items()},
            "status_fraction": {
                k: round(v / denom, 6) if denom else 0.0
                for k, v in self.status_seconds.items()
            },
            "category_seconds": {k: round(v, 3) for k, v in self.category_seconds.items()},
            "quality": quality,
            "derived_labels": self.derived,
        }


def parse_raw_label(raw: str) -> dict:
    """Split a raw annotation label into root, quality, bass, slash, no_chord."""
    label = (raw or "").strip()
    if not label or label in {"N", "NC", "X"}:
        return {"no_chord": True, "root": None, "quality": "", "bass": None, "slash": False}
    # "6/9" and "9/6" are qualities, not slash chords.
    if re.search(r"6/9|9/6", label):
        body, bass, slash = label, None, False
    else:
        body, sep, bass = label.partition("/")
        slash = bool(sep and bass and bass not in {"X", "*"})
    if ":" in body:
        root, quality = body.split(":", 1)
    else:
        match = re.match(r"^([A-G][#b]?)(.*)$", body)
        if not match:
            return {"no_chord": False, "root": None, "quality": body, "bass": bass or None, "slash": slash}
        root, quality = match.group(1), match.group(2)
    return {
        "no_chord": False,
        "root": root,
        "quality": quality.strip(),
        "bass": bass.strip() if bass else None,
        "slash": slash and pitch_class_from_name(root) != pitch_class_from_name(bass),
    }


def _is_structural(raw: str) -> bool:
    label = (raw or "").strip().lower()
    if not label:
        return False
    if label in STRUCTURAL_LABELS:
        return True
    return bool(re.match(
        r"^(verse|refrain|bridge|chorus|intro|outro|break|interlude|coda|tag|"
        r"instrumental|pre-?chorus|solo)\b",
        label,
    ))


def _interval_pcs(interval_set: str) -> set[int] | None:
    """Parse a Harte interval set like ``(b3,5,b7,11)`` to pitch classes."""
    body = interval_set.strip().strip("()[]")
    if not body:
        return None
    pcs = {0}  # the root is always implied
    for token in body.split(","):
        token = token.strip().lower()
        if not token or token.startswith("*"):
            continue
        accidental = 0
        while token and token[0] in "#b":
            accidental += 1 if token[0] == "#" else -1
            token = token[1:]
        if not token or token not in _DEGREE_SEMITONES:
            return None
        pcs.add((_DEGREE_SEMITONES[token] + accidental) % 12)
    return pcs


def _quality_pcs(quality: str) -> set[int]:
    return {interval % 12 for interval in QUALITY_INTERVALS_170[quality]}


def classify_interval_set(interval_set: str) -> tuple[str, str | None]:
    """Best-match a Harte interval set against the 170 templates.

    Exact pitch-class equality → ``exact``. If a 170 template covers ≥66% of
    the raw tones (e.g. a power chord vs major, or a 7(b9) vs 7), the label is
    a ``collapse``. Otherwise the raw sonority is unrepresentable.
    """
    raw_pcs = _interval_pcs(interval_set)
    if not raw_pcs:
        return "unrepresentable", None
    best_quality = None
    best_score = 0.0
    for quality in QUALITIES_14:
        template = _quality_pcs(quality)
        if raw_pcs == template:
            return "exact", quality
        coverage = len(raw_pcs & template) / len(raw_pcs)
        if coverage > best_score:
            best_score, best_quality = coverage, quality
    if best_quality is not None and best_score >= 0.66:
        return "collapse", best_quality
    return "unrepresentable", None


def classify_quality(quality: str) -> tuple[str, str | None]:
    """Return (status, mapped_170) for a raw quality string."""
    raw = (quality or "").strip()
    if raw == "M":
        raw = "maj"
    elif raw == "m":
        raw = "min"
    q = raw.lower()
    if q.startswith("(") or q.startswith("["):
        return classify_interval_set(raw)
    # Harte parenthesised alterations: maj(*3), 7(b9) -> base quality.
    base = re.sub(r"\(.*\)$", "", q).strip()
    if base != q and base:
        status, mapped = classify_quality(base)
        # The parenthetical adds or omits tones; the 170 class loses that.
        return ("collapse" if status in {"exact", "collapse"} else status), mapped
    if "*" in q:
        return "unrepresentable", None
    if q in EXACT_ALIASES:
        return "exact", EXACT_ALIASES[q]
    if q in EXACT_170:
        return "exact", "maj6" if q == "6" else ("hdim7" if q == "min7b5" else q)
    if q in COLLAPSE_ALIASES:
        return "collapse", COLLAPSE_ALIASES[q]
    if q in COLLAPSE_170:
        return "collapse", COLLAPSE_170[q]
    if q.startswith(UNREPRESENTABLE_PREFIXES) or q in {"add9", "madd9", "6/9", "69"}:
        return "unrepresentable", None
    return "unrepresentable", None


def category_of(quality: str) -> str:
    raw = (quality or "").strip()
    if raw == "M":
        raw = "maj"
    elif raw == "m":
        raw = "min"
    q = raw.lower()
    if q.startswith("("):
        pcs = _interval_pcs(raw)
        if pcs == {0, 7}:
            return "power"
        return "interval_set"
    if "*" in q:
        return "interval_set"
    if q in {"", "major"}:
        return "triad"
    if q == "minor":
        return "triad"
    if q in {"5", "power"} or q.endswith("5") and q.startswith("5"):
        return "power"
    if q.startswith("add") or q.startswith("madd"):
        return "add9"
    if q in {"6/9", "69"}:
        return "six_nine"
    if q in {"7sus4", "sus7", "7sus2", "9sus4"}:
        return "sus7"
    if q in {"alt", "alt7", "7alt"} or q.startswith("7#") or q.startswith("7b"):
        return "altered"
    if q in {"9", "11", "13", "maj9", "min9", "maj11", "min11", "maj13", "min13"}:
        return "extended"
    if q in {"maj", "min", "dim", "aug", "", "major", "minor"}:
        return "triad"
    if q in {"min6", "maj6", "6", "m6"}:
        return "sixth"
    if q in {"sus2", "sus4"}:
        return "sus"
    if q in {"7", "maj7", "min7", "dim7", "hdim7", "min7b5", "minmaj7"}:
        return "seventh"
    return "other"


# ---- readers ---------------------------------------------------------------


def _guitarset(root: Path):
    for path in sorted((root / "guitarset" / "raw" / "annotation").glob("*.jams")):
        data = json.loads(path.read_text())
        for ann in data.get("annotations", []):
            if ann.get("namespace") != "chord":
                continue
            for entry in ann.get("data", []):
                yield "guitarset", path.stem, entry["time"], entry["time"] + entry.get("duration", 0.0), entry["value"]


def _csv_rwc(root: Path):
    for path in sorted((root / "rwc" / "raw" / "chords" / "RWC-P").glob("*.csv")):
        for line in path.read_text(errors="replace").splitlines():
            parts = line.strip().split(";")
            if len(parts) < 3:
                continue
            try:
                start, end = float(parts[0]), float(parts[1])
            except ValueError:
                continue
            yield "rwc_p", path.stem, start, end, parts[2]


def _csv_idmt(root: Path):
    for path in sorted((root / "idmt_smt_guitar" / "raw" / "audio" / "dataset4").rglob("annotation/chords/*.csv")):
        entries: list[tuple[float, str]] = []
        for line in path.read_text(errors="replace").splitlines():
            parts = line.strip().split(",")
            if len(parts) < 2 or ":" not in parts[1]:
                continue
            try:
                entries.append((float(parts[0]), parts[1].split(":", 1)[1].strip()))
            except ValueError:
                continue
        entries.sort()
        for index, (start, chord) in enumerate(entries):
            end = entries[index + 1][0] if index + 1 < len(entries) else start + 2.0
            yield "idmt_d4", path.stem, start, end, chord


def _lab(root: Path):
    for path in sorted((root / "annotations").rglob("*.lab")):
        source = f"{path.parent.parent.name}:{path.parent.name}" if path.parent.parent.name else path.parent.name
        for line in path.read_text(errors="replace").splitlines():
            parts = line.strip().split()
            if len(parts) < 3:
                continue
            try:
                start, end = float(parts[0]), float(parts[1])
            except ValueError:
                continue
            yield source, path.stem, start, end, parts[2]


def _timelines(root: Path):
    for source, sub in (("guitar_techs", "guitar_techs"), ("egset12", "egset12")):
        for path in sorted((root / sub / "processed" / "timelines").glob("*.json")):
            try:
                rows = json.loads(path.read_text())
            except json.JSONDecodeError:
                continue
            for row in rows:
                yield source, path.stem, float(row["start"]), float(row["end"]), row["chord"]


def build_stats(root: Path = DATA_ROOT) -> dict:
    sources: dict[str, SourceStats] = defaultdict(SourceStats)
    derived_sources = {"guitar_techs", "egset12"}
    readers = [
        ("guitarset", _guitarset),
        ("rwc", _csv_rwc),
        ("idmt", _csv_idmt),
        ("annotations", _lab),
        ("timelines", _timelines),
    ]
    for _, reader in readers:
        for source, track, start, end, raw in reader(root):
            sources[source].derived = source in derived_sources
            sources[source].add(track, start, end, raw)

    payload = {
        "sources": {name: stats.to_dict() for name, stats in sorted(sources.items())},
        "derived_sources": sorted(derived_sources),
        "notes": [
            "Guitar-TECHS/EGSet12 rows are MIDI-derived chord timelines, not raw human chord annotations.",
            "Slakh labels are MIDI-template-derived and are not included here as raw annotations.",
            "Interval-set labels (Harte parentheses) are counted as unrepresentable by the flat 170 vocabulary.",
            "JAAH/Isophonics/Billboard .lab labels are research-only annotation sources; audio is not redistributed.",
        ],
    }
    payload["combined"] = _combined(sources)
    return payload


def _combined(sources: dict[str, SourceStats]) -> dict:
    combined = SourceStats()
    for stats in sources.values():
        combined.tracks |= stats.tracks
        combined.chords += stats.chords
        combined.seconds += stats.seconds
        combined.no_chord_seconds += stats.no_chord_seconds
        combined.structural_seconds += stats.structural_seconds
        combined.slash_chords += stats.slash_chords
        combined.slash_seconds += stats.slash_seconds
        combined.status_seconds.update(stats.status_seconds)
        combined.quality_seconds.update(stats.quality_seconds)
        combined.quality_chords.update(stats.quality_chords)
        combined.category_seconds.update(stats.category_seconds)
        for quality, tracks in stats.quality_tracks.items():
            combined.quality_tracks[quality] |= tracks
    return combined.to_dict()


def track_support_170(root: Path = DATA_ROOT) -> dict:
    """Per-class track support from existing 170 sidecars (real + derived)."""
    from scripts.chord_v2_tags import read_tags

    support: dict[int, set[str]] = defaultdict(set)
    source_counts: Counter = Counter()
    for sub in ("guitarset", "egset12", "guitar_techs", "idmt_smt_guitar", "rwc"):
        for path in sorted((root / sub / "processed" / "chord170").glob("*.npz")):
            try:
                import numpy as np

                with np.load(path, allow_pickle=True) as data:
                    labels = data["labels170"].astype(int)
                    track = str(data["track_id"].item()) if "track_id" in data.files else path.stem
            except Exception:
                continue
            tags = read_tags(path, source=sub)
            for label in set(labels.tolist()):
                support[int(label)].add(track)
            source_counts[tags["license_class"]] += 1
    return {
        "classes_with_support": len(support),
        "class_track_support": {int(k): len(v) for k, v in sorted(support.items())},
        "classes_below_10_tracks": sorted(int(k) for k, v in support.items() if len(v) < 10),
        "source_files_by_license": dict(source_counts),
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-root", type=Path, default=DATA_ROOT)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--no-track-support", action="store_true")
    args = parser.parse_args(argv)

    payload = build_stats(args.data_root)
    if not args.no_track_support:
        payload["track_support_170"] = track_support_170(args.data_root)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(payload, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(f"wrote {args.out}")
    for name, stats in payload["sources"].items():
        frac = stats["status_fraction"]
        print(
            f"{name:28s} tracks={stats['tracks']:4d} chord_s={stats['chord_seconds']:9.1f} "
            f"exact={frac.get('exact', 0):.3f} collapse={frac.get('collapse', 0):.3f} "
            f"unrep={frac.get('unrepresentable', 0):.3f} slash={stats['slash_fraction_of_chord_time']:.3f}"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
