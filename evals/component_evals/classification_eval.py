"""Compatibility entry point; component implementations live in their own files."""
from __future__ import annotations

import argparse

from laya_eval import run as run_laya
from tool_selection_eval import run as run_tools


def main() -> None:
    """Keep the earlier Laya and tool-trace commands working during migration."""
    parser = argparse.ArgumentParser(description="Compatibility CLI for component evaluations")
    parser.add_argument("mode", choices=("laya-independent", "laya-context", "deepeval"))
    parser.add_argument("--component", choices=("rag", "response", "tools"))
    args = parser.parse_args()
    if args.mode == "laya-independent":
        run_laya("independent")
    elif args.mode == "laya-context":
        run_laya("context")
    elif args.component == "tools":
        run_tools()
    else:
        parser.error("Use eval_components.py for the split RAG and answer evaluations.")


if __name__ == "__main__":
    main()
