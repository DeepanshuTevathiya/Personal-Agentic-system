"""Run deterministic API/guard checks and/or end-to-end pipeline evaluations."""
from __future__ import annotations

import argparse


def main() -> None:
    parser = argparse.ArgumentParser(description="Run Nexus pipeline-level evaluations")
    parser.add_argument(
        "--only",
        choices=("deterministic", "e2e"),
        action="append",
        help="Select checks to run; omit to run both.",
    )
    parser.add_argument("--no-judge", action="store_true", help="Skip OpenAI GEval judge in E2E runs.")
    args = parser.parse_args()
    selected = set(args.only or ("deterministic", "e2e"))

    if "deterministic" in selected:
        from deterministic_checks import run as run_deterministic

        print("\n=== Deterministic API, Auth, Isolation & Guard Checks ===")
        run_deterministic()

    if "e2e" in selected:
        from e2e_pipeline_eval import run as run_e2e

        print("\n=== End-to-End Graph Pipeline Evaluation ===")
        run_e2e(use_judge=not args.no_judge)


if __name__ == "__main__":
    main()
