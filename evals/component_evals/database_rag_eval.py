"""Compatibility entry point for the former combined database RAG evaluation."""
from __future__ import annotations

import argparse

from answer_generation_eval import run as run_answers
from memory_retrieval_eval import run as run_memory


def main() -> None:
    """Run retrieval and grounded-answer evaluation using the split components."""
    parser = argparse.ArgumentParser(description="Compatibility CLI for database RAG evaluation")
    parser.add_argument("--user-id", type=int, default=2)
    parser.add_argument("--top-k", type=int, default=5)
    parser.add_argument("--limit-per-source", type=int, default=0)
    args = parser.parse_args()
    run_memory(args.user_id, args.top_k, args.limit_per_source)
    run_answers(args.user_id, args.top_k, args.limit_per_source)


if __name__ == "__main__":
    main()
