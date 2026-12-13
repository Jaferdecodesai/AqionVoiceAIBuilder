"""Field-level accuracy for post-call lead extraction.

Gold and predicted JSONL rows share an id and a lead object. A field matches
when both sides are empty, or both sides casefold to the same text.
This does not call a model.
"""

from __future__ import annotations

import json
import sys

FIELDS = ("customer_name", "company_name", "phone_number", "email", "requirement_summary", "location")


def _norm(value) -> str:
    return str(value or "").strip().casefold().rstrip(".")


def score(gold_rows, predicted_rows) -> dict:
    predicted = {row["id"]: row.get("lead") or {} for row in predicted_rows}
    totals = {field: {"correct": 0, "count": 0} for field in FIELDS}
    missing = []
    for row in gold_rows:
        lead = predicted.get(row["id"])
        if lead is None:
            missing.append(row["id"])
            lead = {}
        gold = row.get("lead") or {}
        for field in FIELDS:
            totals[field]["count"] += 1
            if _norm(gold.get(field)) == _norm(lead.get(field)):
                totals[field]["correct"] += 1
    report = {
        field: {"correct": bucket["correct"], "count": bucket["count"], "accuracy": bucket["correct"] / bucket["count"] if bucket["count"] else 0}
        for field, bucket in totals.items()
    }
    return {"fields": report, "missing_ids": missing}


def _load(path):
    rows = []
    with open(path, encoding="utf-8") as handle:
        for line in handle:
            if line.strip():
                rows.append(json.loads(line))
    return rows


def main(argv) -> int:
    if len(argv) != 3:
        print("usage: python eval/lead_accuracy.py GOLD.jsonl PREDICTED.jsonl", file=sys.stderr)
        return 2
    print(json.dumps(score(_load(argv[1]), _load(argv[2])), indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
