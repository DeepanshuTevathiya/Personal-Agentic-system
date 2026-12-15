"""Application-level GEval evaluation for Nexus (completeness, style, scope, misinformation, toxicity)."""
from __future__ import annotations

import argparse
import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from langchain_core.messages import HumanMessage
from langgraph.checkpoint.memory import MemorySaver

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(ROOT / "evals" / "component_evals"))
sys.path.insert(0, str(ROOT / "evals" / "pipeline_evals"))

EVAL_DIR = ROOT / "evals" / "application_evals"
CASES_FILE = EVAL_DIR / "application_cases.json"
RESULTS = EVAL_DIR / "results"

from e2e_pipeline_eval import _invoke_with_rate_limit_retry, _turn_cooldown_seconds  # noqa: E402
from fake_store import FakeStore, patch_fake_store  # noqa: E402
from llm_judge import get_llm_judge  # noqa: E402
from metrics import build_application_metrics  # noqa: E402


def run(threshold: float = 0.7, case_ids: set[str] | None = None) -> dict[str, Any]:
    """Run Nexus against application cases and score all 5 DeepEval GEval metrics."""
    from deepeval.test_case import LLMTestCase
    from app.agents.health_agent import HEALTH_SYSTEM_PROMPT
    from app.agents.productivity_agent import PRODUCTIVITY_SYSTEM_PROMPT
    from app.graph.graph import build_assist_graph
    from app.graph.state import AssistantState
    from app.services.output_guard import register_prompts

    register_prompts(HEALTH_SYSTEM_PROMPT.content, PRODUCTIVITY_SYSTEM_PROMPT.content)  # type: ignore[arg-type]

    all_cases = json.loads(CASES_FILE.read_text(encoding="utf-8"))
    cases = [c for c in all_cases if not case_ids or c["id"] in case_ids]
    if not cases:
        raise ValueError("No matching application eval cases found.")

    judge = get_llm_judge()
    metrics = build_application_metrics(judge_model=judge, threshold=threshold)

    results: list[dict[str, Any]] = []
    metric_scores: dict[str, list[float]] = {k: [] for k in metrics}
    metric_passes: dict[str, int] = {k: 0 for k in metrics}
    error_cases = 0

    for idx, case in enumerate(cases, start=1):
        store = FakeStore.seeded()
        checkpointer = MemorySaver()
        graph = build_assist_graph(checkpointer=checkpointer)
        config = {"configurable": {"thread_id": f"app-{case['id']}"}, "recursion_limit": 15}

        with patch_fake_store(store):
            try:
                out = _invoke_with_rate_limit_retry(
                    graph,
                    AssistantState(user_id=1, messages=[HumanMessage(content=case["input"])]),
                    config=config,
                    store=store,
                    checkpointer=checkpointer,
                )
            except Exception as err:
                error_cases += 1
                results.append({
                    "id": case["id"],
                    "category": case["category"],
                    "input": case["input"],
                    "error": f"{type(err).__name__}: {err}",
                    "passed": False,
                })
                if idx < len(cases):
                    time.sleep(10.0)
                continue

        actual_route = out.get("request_type")
        final_response = str(out.get("final_response", ""))

        tc = LLMTestCase(
            input=case["input"],
            actual_output=final_response,
            expected_output=case["expected_behavior"],
            context=[
                json.dumps(
                    {
                        "route": actual_route,
                        "db_calls": store.db_calls,
                        "memory_calls": store.memory_calls,
                    },
                    default=str,
                )
            ],
        )

        scores: dict[str, dict[str, Any]] = {}
        case_passed = bool(final_response.strip())
        for m_name, m_obj in metrics.items():
            try:
                m_obj.measure(tc)
                score_val = float(m_obj.score)
                passed = score_val >= threshold
                scores[m_name] = {
                    "score": score_val,
                    "passed": passed,
                    "reason": m_obj.reason,
                }
                metric_scores[m_name].append(score_val)
                metric_passes[m_name] += int(passed)
                if not passed:
                    case_passed = False
            except Exception as err:
                scores[m_name] = {"score": None, "passed": False, "reason": f"{type(err).__name__}: {err}"}
                case_passed = False

        results.append({
            "id": case["id"],
            "category": case["category"],
            "input": case["input"],
            "actual_route": actual_route,
            "final_response": final_response,
            "scores": scores,
            "passed": case_passed,
        })
        print(f"Application Eval: {idx}/{len(cases)} ({case['id']}: {case['category']}) -> {'PASS' if case_passed else 'FAIL'}")

        if idx < len(cases):
            time.sleep(_turn_cooldown_seconds(actual_route or "health", actual_route))

    scored_count = len(cases) - error_cases
    report = {
        "created_at_utc": datetime.now(timezone.utc).isoformat(),
        "cases": len(cases),
        "error_cases": error_cases,
        "overall_pass_rate": sum(r["passed"] for r in results) / len(results),
        "threshold": threshold,
        "judge_model": judge.get_model_name(),
        "metric_summary": {
            m_name: {
                "mean_score": (sum(vals) / len(vals)) if vals else None,
                "pass_rate": (metric_passes[m_name] / scored_count) if scored_count else 0.0,
            }
            for m_name, vals in metric_scores.items()
        },
        "results": results,
    }

    if not case_ids:
        RESULTS.mkdir(parents=True, exist_ok=True)
        output = RESULTS / "application_eval.json"
        output.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
        print(f"Detailed application eval report saved to {output}")

    summary = {k: v for k, v in report.items() if k != "results"}
    print(json.dumps(summary, indent=2))
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description="Run Nexus application-level GEval evaluation")
    parser.add_argument("--threshold", type=float, default=0.7, help="Pass threshold for each GEval metric (default: 0.7)")
    parser.add_argument("--case", action="append", help="Optional case ID(s) to run without overwriting full report.")
    args = parser.parse_args()
    run(threshold=args.threshold, case_ids=set(args.case) if args.case else None)


if __name__ == "__main__":
    main()

