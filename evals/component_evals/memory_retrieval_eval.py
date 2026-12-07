"""Measure live memory search recall against a local, user-filtered DB export."""
from __future__ import annotations

import argparse
import json
from collections import defaultdict
from datetime import datetime, timezone

from database_eval_common import RESULTS, load_snapshot, make_query, retrieve_for_query, selected_records


def _summary(rows: list[dict]) -> dict:
    """Summarize retrieval quality separately from missing memory indexing."""
    indexed = [row for row in rows if row["indexed"]]
    return {
        "source_records": len(rows),
        "memory_index_coverage": len(indexed) / len(rows) if rows else None,
        "recall_at_k_all_records": sum(row["hit"] for row in rows) / len(rows) if rows else None,
        "recall_at_k_indexed_records": sum(row["hit"] for row in indexed) / len(indexed) if indexed else None,
        "mrr_indexed_records": (
            sum((1 / row["rank"]) if row["rank"] else 0 for row in indexed) / len(indexed)
            if indexed else None
        ),
    }


def run(user_id: int = 2, top_k: int = 5, limit_per_source: int = 0) -> dict:
    """Query the live read-only retrieval path and save aggregate metrics."""
    snapshot = load_snapshot(user_id)
    indexed_pairs = {
        (memory["source_type"], str(memory["source_id"]))
        for memory in snapshot["memories"] if memory.get("user_id") == user_id
    }
    grouped: dict[str, list[dict]] = defaultdict(list)
    for source_type, source in selected_records(snapshot, limit_per_source):
        query, _ = make_query(source_type, source)
        retrieved = retrieve_for_query(user_id, query, source_type, top_k)
        ids = [str(item.get("source_id")) for item in retrieved if item.get("source_type") == source_type]
        hit = str(source["id"]) in ids
        grouped[source_type].append({
            "indexed": (source_type, str(source["id"])) in indexed_pairs,
            "hit": hit,
            "rank": ids.index(str(source["id"])) + 1 if hit else None,
        })

    all_rows = [row for source_rows in grouped.values() for row in source_rows]
    report = {
        "user_id": user_id,
        "top_k": top_k,
        "created_at_utc": datetime.now(timezone.utc).isoformat(),
        "overall": _summary(all_rows),
        "by_source_type": {name: _summary(rows) for name, rows in grouped.items()},
    }
    RESULTS.mkdir(parents=True, exist_ok=True)
    output = RESULTS / f"memory_retrieval_user_{user_id}.json"
    output.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))
    print(f"Retrieval report saved to {output}")
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate live Nexus memory retrieval")
    parser.add_argument("--user-id", type=int, default=2)
    parser.add_argument("--top-k", type=int, default=5)
    parser.add_argument("--limit-per-source", type=int, default=0)
    args = parser.parse_args()
    run(args.user_id, args.top_k, args.limit_per_source)


if __name__ == "__main__":
    main()
