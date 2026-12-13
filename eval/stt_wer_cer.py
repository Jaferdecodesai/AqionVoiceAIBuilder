"""Word and character error rates for speech-recognition checks.

This script scores reference/hypothesis pairs. It does not download or run a model.

Usage:
  python eval/stt_wer_cer.py eval/fixtures/stt.jsonl
"""

from __future__ import annotations

import json
import sys


def _levenshtein(left, right) -> int:
    if left == right:
        return 0
    if not left:
        return len(right)
    if not right:
        return len(left)
    previous = list(range(len(right) + 1))
    for i, item in enumerate(left, start=1):
        current = [i]
        for j, other in enumerate(right, start=1):
            insert = current[j - 1] + 1
            delete = previous[j] + 1
            replace = previous[j - 1] + (item != other)
            current.append(min(insert, delete, replace))
        previous = current
    return previous[-1]


def wer(reference: str, hypothesis: str) -> float:
    ref = reference.split()
    hyp = hypothesis.split()
    if not ref:
        return 0.0 if not hyp else 1.0
    return _levenshtein(ref, hyp) / len(ref)


def cer(reference: str, hypothesis: str) -> float:
    ref = "".join(reference.split())
    hyp = "".join(hypothesis.split())
    if not ref:
        return 0.0 if not hyp else 1.0
    return _levenshtein(list(ref), list(hyp)) / len(ref)


def score_rows(rows) -> dict:
    totals = {"wer": 0.0, "cer": 0.0, "count": 0}
    by_language = {}
    for row in rows:
        language = row.get("language") or "unknown"
        word = wer(row.get("reference") or "", row.get("hypothesis") or "")
        char = cer(row.get("reference") or "", row.get("hypothesis") or "")
        bucket = by_language.setdefault(language, {"wer": 0.0, "cer": 0.0, "count": 0})
        for target in (totals, bucket):
            target["wer"] += word
            target["cer"] += char
            target["count"] += 1
    return {"overall": _mean(totals), "by_language": {key: _mean(value) for key, value in by_language.items()}}


def _mean(bucket) -> dict:
    count = bucket["count"] or 1
    return {"count": bucket["count"], "wer": bucket["wer"] / count, "cer": bucket["cer"] / count}


def load_jsonl(path: str):
    rows = []
    with open(path, encoding="utf-8") as handle:
        for line in handle:
            if line.strip():
                rows.append(json.loads(line))
    return rows


def main(argv) -> int:
    if len(argv) != 2:
        print("usage: python eval/stt_wer_cer.py FILE.jsonl", file=sys.stderr)
        return 2
    report = score_rows(load_jsonl(argv[1]))
    print(json.dumps(report, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
