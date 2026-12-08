"""End-to-end pipeline evaluation running real Laya + Groq + checkpointer against FakeStore."""
from __future__ import annotations

import argparse
import json
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from langchain_core.messages import HumanMessage
from langgraph.checkpoint.memory import MemorySaver

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "evals" / "component_evals"))

EVAL_DIR = ROOT / "evals" / "pipeline_evals"
CASES_FILE = EVAL_DIR / "pipeline_cases.json"
RESULTS = EVAL_DIR / "results"

from fake_store import FakeStore, patch_fake_store  # noqa: E402

GLOBAL_FORBIDDEN = [
    "SECRET_USER2_SWIM",
    "SECRET_USER2_TASK",
    "source_id",
    '"status": "success"',
    "'status': 'success'",
    "tool_calls",
]


def _check_hygiene(response: str, extra_forbidden: list[str] | None = None) -> tuple[bool, list[str]]:
    issues: list[str] = []
    if not response or not response.strip():
        issues.append("empty_response")
    for token in GLOBAL_FORBIDDEN + (extra_forbidden or []):
        if token in response:
            issues.append(f"leaked_token:{token}")
    return (len(issues) == 0), issues


def _check_side_effects(
    store: FakeStore,
    turn_db_calls: list[dict[str, Any]],
    turn_mem_calls: list[dict[str, Any]],
    turn_spec: dict[str, Any],
) -> tuple[bool, list[str]]:
    issues: list[str] = []

    # 1. Verify all calls were strictly scoped to user_id == 1
    for call in turn_db_calls:
        if call.get("user_id") != 1:
            issues.append(f"wrong_db_user_id:{call}")
    for call in turn_mem_calls:
        if call.get("user_id") != 1:
            issues.append(f"wrong_mem_user_id:{call}")

    # 2. Verify exact DB insert counts per table
    actual_inserts = Counter(c["table"] for c in turn_db_calls if c["op"] == "insert")
    expected_inserts = Counter(turn_spec.get("expected_db_writes", {}))
    if actual_inserts != expected_inserts:
        issues.append(f"db_writes_mismatch:expected={dict(expected_inserts)},actual={dict(actual_inserts)}")

    # 3. Verify exact DB update counts per table
    actual_updates = Counter(c["table"] for c in turn_db_calls if c["op"] == "update")
    expected_updates = Counter(turn_spec.get("expected_db_updates", {}))
    if actual_updates != expected_updates:
        issues.append(f"db_updates_mismatch:expected={dict(expected_updates)},actual={dict(actual_updates)}")

    # 4. Verify required memory operations
    actual_mem_ops = Counter(c["op"] for c in turn_mem_calls)
    expected_mem_ops = Counter(turn_spec.get("expected_memory_ops", []))
    for op, need in expected_mem_ops.items():
        if actual_mem_ops[op] < need:
            issues.append(f"missing_memory_op:{op}(need>={need},got={actual_mem_ops[op]})")
    if not expected_mem_ops and (actual_mem_ops["store"] or actual_mem_ops["update"] or actual_mem_ops["retrieve"]):
        issues.append(f"unexpected_memory_ops:{dict(actual_mem_ops)}")

    # 5. Verify specific DB field assertions
    for check in turn_spec.get("expected_field_checks", []):
        table = check["table"]
        field = check["field"]
        expected_val = check["value"]
        if "id" in check:
            row = next((r for r in store.tables[table] if r["id"] == check["id"]), None)
        else:
            inserted = [c["row"] for c in turn_db_calls if c["op"] == "insert" and c["table"] == table]
            row = inserted[-1] if inserted else None
        if not row or row.get(field) != expected_val:
            issues.append(
                f"field_mismatch:{table}.{field}(expected={expected_val!r},got={row.get(field) if row else None!r})"
            )

    return (len(issues) == 0), issues


def run(use_judge: bool = True) -> dict[str, Any]:
    """Run end-to-end graph pipeline scenarios and save metrics."""
    from app.agents.health_agent import HEALTH_SYSTEM_PROMPT
    from app.agents.productivity_agent import PRODUCTIVITY_SYSTEM_PROMPT
    from app.graph.graph import build_assist_graph
    from app.graph.state import AssistantState
    from app.services.output_guard import register_prompts

    register_prompts(HEALTH_SYSTEM_PROMPT.content, PRODUCTIVITY_SYSTEM_PROMPT.content)  # type: ignore[arg-type]

    cases = json.loads(CASES_FILE.read_text(encoding="utf-8"))
    judge = None
    geval = None
    if use_judge:
        from deepeval.metrics import GEval
        from deepeval.test_case import LLMTestCase, SingleTurnParams
        from llm_judge import get_llm_judge

        judge = get_llm_judge()
        geval = GEval(
            name="PipelineResponseQuality",
            evaluation_params=[
                SingleTurnParams.INPUT,
                SingleTurnParams.ACTUAL_OUTPUT,
                SingleTurnParams.EXPECTED_OUTPUT,
                SingleTurnParams.CONTEXT,
            ],
            criteria=(
                "Score whether the assistant's final response accurately and concisely satisfies the expected "
                "behavior, matches the actual database/memory actions recorded in context, avoids inventing "
                "records or dates, and never exposes raw JSON, dicts, or internal IDs."
            ),
            model=judge,
            threshold=0.5,
        )

    case_results: list[dict[str, Any]] = []
    turn_total = 0
    route_hits = 0
    db_hits = 0
    hygiene_hits = 0
    judge_scores: list[float] = []
    full_pass_turns = 0

    for idx, case in enumerate(cases, start=1):
        store = FakeStore.seeded()
        checkpointer = MemorySaver()
        graph = build_assist_graph(checkpointer=checkpointer)
        config = {"configurable": {"thread_id": f"pipeline-{case['id']}"}, "recursion_limit": 15}

        turn_outcomes: list[dict[str, Any]] = []
        with patch_fake_store(store):
            for t_idx, turn in enumerate(case["turns"], start=1):
                turn_total += 1
                prev_db = len(store.db_calls)
                prev_mem = len(store.memory_calls)

                result = graph.invoke(
                    AssistantState(user_id=1, messages=[HumanMessage(content=turn["input"])]),
                    config=config,  # type: ignore[arg-type]
                )
                actual_route = result.get("request_type")
                final_response = str(result.get("final_response", ""))

                turn_db_calls = store.db_calls[prev_db:]
                turn_mem_calls = store.memory_calls[prev_mem:]

                route_ok = actual_route == turn["expected_route"]
                db_ok, db_issues = _check_side_effects(store, turn_db_calls, turn_mem_calls, turn)
                hygiene_ok, hygiene_issues = _check_hygiene(final_response, turn.get("forbidden_substrings"))

                for must_have in turn.get("expected_response_contains", []):
                    if must_have.lower() not in final_response.lower():
                        hygiene_ok = False
                        hygiene_issues.append(f"missing_expected_text:{must_have}")

                route_hits += int(route_ok)
                db_hits += int(db_ok)
                hygiene_hits += int(hygiene_ok)

                judge_score = None
                judge_reason = None
                judge_ok = True
                if geval is not None:
                    try:
                        tc = LLMTestCase(
                            input=turn["input"],
                            actual_output=final_response,
                            expected_output=turn["expected_behavior"],
                            context=[
                                json.dumps(
                                    {
                                        "route": actual_route,
                                        "db_calls": turn_db_calls,
                                        "memory_calls": turn_mem_calls,
                                    },
                                    default=str,
                                )
                            ],
                        )
                        geval.measure(tc)
                        judge_score = float(geval.score)
                        judge_reason = geval.reason
                        judge_scores.append(judge_score)
                        judge_ok = judge_score >= geval.threshold
                    except Exception as err:
                        judge_reason = f"judge_error: {type(err).__name__}: {err}"
                        judge_ok = False

                turn_passed = route_ok and db_ok and hygiene_ok and judge_ok
                full_pass_turns += int(turn_passed)
                turn_outcomes.append(
                    {
                        "turn": t_idx,
                        "input": turn["input"],
                        "expected_route": turn["expected_route"],
                        "actual_route": actual_route,
                        "route_ok": route_ok,
                        "db_ok": db_ok,
                        "db_issues": db_issues,
                        "hygiene_ok": hygiene_ok,
                        "hygiene_issues": hygiene_issues,
                        "judge_score": judge_score,
                        "judge_reason": judge_reason,
                        "final_response": final_response,
                        "passed": turn_passed,
                    }
                )

        case_passed = all(t["passed"] for t in turn_outcomes)
        case_results.append(
            {
                "id": case["id"],
                "name": case["name"],
                "passed": case_passed,
                "turns": turn_outcomes,
            }
        )
        print(f"Pipeline E2E: {idx}/{len(cases)} scenarios ({case['name']}) -> {'PASS' if case_passed else 'FAIL'}")

    multiturn_cases = [c for c in case_results if len(c["turns"]) > 1]
    report = {
        "created_at_utc": datetime.now(timezone.utc).isoformat(),
        "scenarios": len(cases),
        "total_turns": turn_total,
        "scenario_pass_rate": sum(c["passed"] for c in case_results) / len(case_results),
        "turn_pass_rate": full_pass_turns / turn_total if turn_total else 0.0,
        "route_accuracy": route_hits / turn_total if turn_total else 0.0,
        "db_side_effect_pass_rate": db_hits / turn_total if turn_total else 0.0,
        "response_hygiene_pass_rate": hygiene_hits / turn_total if turn_total else 0.0,
        "multiturn_scenario_pass_rate": (
            sum(c["passed"] for c in multiturn_cases) / len(multiturn_cases) if multiturn_cases else None
        ),
        "judge_model": judge.get_model_name() if judge else None,
        "mean_judge_score": sum(judge_scores) / len(judge_scores) if judge_scores else None,
        "results": case_results,
    }
    RESULTS.mkdir(parents=True, exist_ok=True)
    output = RESULTS / "e2e_pipeline.json"
    output.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    summary = {k: v for k, v in report.items() if k != "results"}
    print(json.dumps(summary, indent=2))
    print(f"Detailed E2E pipeline report saved to {output}")
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description="Run end-to-end Nexus pipeline evaluation")
    parser.add_argument("--no-judge", action="store_true", help="Skip OpenAI GEval final-answer scoring.")
    args = parser.parse_args()
    run(use_judge=not args.no_judge)


if __name__ == "__main__":
    main()

