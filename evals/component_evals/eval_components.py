"""Run selected component evaluations or the entire suite from one command."""
from __future__ import annotations

import argparse

from answer_generation_eval import run as run_answers
from laya_eval import run as run_laya
from memory_retrieval_eval import run as run_memory
from tool_selection_eval import run as run_tools


def main() -> None:
    """Run components in a predictable order and pass shared DB options."""
    parser = argparse.ArgumentParser(description="Run Nexus component evaluations")
    parser.add_argument(
        "--only", choices=("laya", "memory", "answers", "tools"), action="append",
        help="Select one or more components; omit to run all four.",
    )
    parser.add_argument("--user-id", type=int, default=2)
    parser.add_argument("--top-k", type=int, default=5)
    parser.add_argument("--limit-per-source", type=int, default=0)
    parser.add_argument("--retry-failed", action="store_true",
                        help="Retry records previously skipped during answer evaluation.")
    parser.add_argument("--restart-answers", action="store_true",
                        help="Ignore the answer checkpoint and reevaluate all records.")
    args = parser.parse_args()
    selected = set(args.only or ("laya", "memory", "answers", "tools"))

    # Laya has two separate evaluations: without history and with prior turns.
    if "laya" in selected:
        print("\n=== Laya: independent messages ===")
        run_laya("independent")
        print("\n=== Laya: conversation context ===")
        run_laya("context")
    if "memory" in selected:
        print("\n=== Memory retrieval ===")
        run_memory(args.user_id, args.top_k, args.limit_per_source)
    if "answers" in selected:
        print("\n=== Answer generation and RAG triad ===")
        run_answers(
            args.user_id,
            args.top_k,
            args.limit_per_source,
            args.retry_failed,
            args.restart_answers,
        )
    if "tools" in selected:
        print("\n=== Tool selection ===")
        run_tools()


if __name__ == "__main__":
    main()
