"""Summarise end-of-speech to first-audio latency.

Each JSONL row is one turn: {"end_of_speech_ms": <number>, "first_audio_ms": <number>}.
The script prints the p50 and p95 of first_audio_ms - end_of_speech_ms.
It does not place a call or measure a live model.
"""

from __future__ import annotations

import json
import math
import sys


def deltas(rows) -> list[float]:
    values = []
    for row in rows:
        values.append(float(row["first_audio_ms"]) - float(row["end_of_speech_ms"]))
    return values


def percentile(values, fraction: float) -> float:
    if not values:
        raise ValueError("No latency samples.")
    ordered = sorted(values)
    if len(ordered) == 1:
        return ordered[0]
    index = (len(ordered) - 1) * fraction
    lower = math.floor(index)
    upper = math.ceil(index)
    if lower == upper:
        return ordered[lower]
    weight = index - lower
    return ordered[lower] * (1 - weight) + ordered[upper] * weight


def summarise(rows) -> dict:
    samples = deltas(rows)
    return {"count": len(samples), "p50_ms": percentile(samples, 0.50), "p95_ms": percentile(samples, 0.95)}


def main(argv) -> int:
    if len(argv) != 2:
        print("usage: python eval/latency_recorder.py FILE.jsonl", file=sys.stderr)
        return 2
    rows = []
    with open(argv[1], encoding="utf-8") as handle:
        for line in handle:
            if line.strip():
                rows.append(json.loads(line))
    print(json.dumps(summarise(rows), indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
