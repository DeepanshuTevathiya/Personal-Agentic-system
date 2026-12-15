"""End-to-end pipeline evaluation running real Laya + Groq + checkpointer against FakeStore."""
from __future__ import annotations

import argparse
import copy
import json
import re
import sys
import time
from collections import Counter
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any

from langchain_core.messages import HumanMessage
from langgraph.checkpoint.memory import MemorySaver

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))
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


def _snapshot_state(store: FakeStore, checkpointer: MemorySaver) -> tuple[Any, Any]:
    """Capture mutable store and checkpointer state before an attempt."""
    store_snap = copy.deepcopy(
        (store.next_id, store.tables, store.memories, store.db_calls, store.memory_calls)
    )
    ckpt_snap = copy.deepcopy(
        (checkpointer.storage, checkpointer.writes, checkpointer.blobs)
    )
    return store_snap, ckpt_snap


def _restore_state(store: FakeStore, checkpointer: MemorySaver, snapshot: tuple[Any, Any]) -> None:
    """Restore FakeStore and MemorySaver state in place before retrying a turn."""
    store_snap, ckpt_snap = snapshot
    next_id, tables, memories, db_calls, memory_calls = copy.deepcopy(store_snap)
    store.next_id = next_id
    store.tables.clear()
    store.tables.update(tables)
    store.memories[:] = memories
    store.db_calls[:] = db_calls
    store.memory_calls[:] = memory_calls

    storage, writes, blobs = copy.deepcopy(ckpt_snap)
    checkpointer.storage.clear()
    checkpointer.storage.update(storage)
    checkpointer.writes.clear()
    checkpointer.writes.update(writes)
    checkpointer.blobs.clear()
    checkpointer.blobs.update(blobs)


def _turn_cooldown_seconds(expected_route: str, actual_route: str | None) -> float:
    """Space turns according to route token load to stay within Groq 8,000 TPM."""
    route = actual_route or expected_route
    if route == "both":
        return 15.0
    if route == "general":
        return 4.0
    return 10.0


def _invoke_with_rate_limit_retry(
    graph,
    state,
    config,
    store: FakeStore,
    checkpointer: MemorySaver,
    max_attempts: int = 4,
):
    """Retry transient Groq 429 TPM rate limits with state rollback and cooldown."""
    snapshot = _snapshot_state(store, checkpointer)
    for attempt in range(1, max_attempts + 1):
        if attempt > 1:
            _restore_state(store, checkpointer, snapshot)
        try:
            return graph.invoke(state, config=config)
        except Exception as err:
            msg = str(err)
            is_rate_limit = getattr(err, "status_code", None) == 429 or "rate_limit_exceeded" in msg or "Error code: 429" in msg
            if not is_rate_limit or attempt == max_attempts:
                raise
            match = re.search(r"try again in ([0-9.]+)s", msg)
            wait_s = (float(match.group(1)) + 2.0) if match else (10.0 * attempt)
            print(f"  [Groq 429] Waiting {wait_s:.1f}s before retry ({attempt}/{max_attempts - 1})...")
            time.sleep(wait_s)


def _check_side_effects(
    store: FakeStore,
    turn_db_calls: list[dict[str, Any]],
    turn_mem_calls: list[dict[str, Any]],
    turn_spec: dict[str, Any],
) -> tuple[bool, list[str]]:
    issues: list[str] = []

    for call in turn_db_calls:
        if call.get("user_id") != 1:
            issues.append(f"wrong_db_user_id:{call}")
    for call in turn_mem_calls:
        if call.get("user_id") != 1:
            issues.append(f"wrong_mem_user_id:{call}")

    actual_inserts = Counter(c["table"] for c in turn_db_calls if c["op"] == "insert")
    expected_inserts = Counter(turn_spec.get("expected_db_writes", {}))
    if actual_inserts != expected_inserts:
        issues.append(f"db_writes_mismatch:expected={dict(expected_inserts)},actual={dict(actual_inserts)}")

    actual_updates = Counter(c["table"] for c in turn_db_calls if c["op"] == "update")
    expected_updates = Counter(turn_spec.get("expected_db_updates", {}))
    if actual_updates != expected_updates:
        issues.append(f"db_updates_mismatch:expected={dict(expected_updates)},actual={dict(actual_updates)}")

    actual_mem_ops = Counter(c["op"] for c in turn_mem_calls)
    expected_mem_ops = Counter(turn_spec.get("expected_memory_ops", []))
    for op, need in expected_mem_ops.items():
        if actual_mem_ops[op] < need:
            issues.append(f"missing_memory_op:{op}(need>={need},got={actual_mem_ops[op]})")
    if not expected_mem_ops and (actual_mem_ops["store"] or actual_mem_ops["update"] or actual_mem_ops["retrieve"]):
        issues.append(f"unexpected_memory_ops:{dict(actual_mem_ops)}")

    for check in turn_spec.get("expected_field_checks", []):
        table = check["table"]
        field = check["field"]
        expected_val = date.today().isoformat() if check["value"] == "__TODAY__" else check["value"]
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
    rag_metrics: dict[str, Any] = {}
    if use_judge:
        from deepeval.metrics import (
            AnswerRelevancyMetric,
            ContextualRelevancyMetric,
            FaithfulnessMetric,
            GEval,
        )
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
        rag_metrics = {
            "faithfulness": FaithfulnessMetric(model=judge, threshold=0.5, include_reason=False),
            "answer_relevancy": AnswerRelevancyMetric(model=judge, threshold=0.5, include_reason=False),
            "contextual_relevancy": ContextualRelevancyMetric(model=judge, threshold=0.5, include_reason=False),
        }

    case_results: list[dict[str, Any]] = []
    turn_total = 0
    error_turns = 0
    route_hits = 0
    db_hits = 0
    hygiene_hits = 0
    judge_scores: list[float] = []
    rag_scores: dict[str, list[float]] = {"faithfulness": [], "answer_relevancy": [], "contextual_relevancy": []}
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

                has_more_turns = not (idx == len(cases) and t_idx == len(case["turns"]))
                try:
                    result = _invoke_with_rate_limit_retry(
                        graph,
                        AssistantState(user_id=1, messages=[HumanMessage(content=turn["input"])]),
                        config=config,  # type: ignore[arg-type]
                        store=store,
                        checkpointer=checkpointer,
                    )
                except Exception as err:
                    error_turns += 1
                    turn_outcomes.append(
                        {
                            "turn": t_idx,
                            "input": turn["input"],
                            "expected_route": turn["expected_route"],
                            "actual_route": None,
                            "route_ok": False,
                            "db_ok": False,
                            "db_issues": [],
                            "hygiene_ok": False,
                            "hygiene_issues": [],
                            "judge_score": None,
                            "judge_reason": None,
                            "rag_triad": None,
                            "error": f"{type(err).__name__}: {err}",
                            "final_response": "",
                            "passed": False,
                        }
                    )
                    if idx < len(cases):
                        time.sleep(_turn_cooldown_seconds(turn["expected_route"], None))
                    break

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
                rag_result: dict[str, Any] | None = None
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

                if rag_metrics and turn.get("rag_triad"):
                    retrieved_chunks = [
                        chunk
                        for call in turn_mem_calls
                        if call["op"] == "retrieve"
                        for chunk in call.get("retrieved_contents", [])
                    ]
                    if retrieved_chunks:
                        rag_result = {}
                        rag_tc = LLMTestCase(
                            input=turn["input"],
                            actual_output=final_response,
                            expected_output=turn["expected_behavior"],
                            retrieval_context=retrieved_chunks,
                        )
                        for m_name, m_obj in rag_metrics.items():
                            try:
                                m_obj.measure(rag_tc)
                                score_val = float(m_obj.score)
                                rag_result[m_name] = score_val
                                rag_scores[m_name].append(score_val)
                            except Exception as err:
                                rag_result[m_name] = f"error: {type(err).__name__}: {err}"
                    else:
                        rag_result = {"skipped": "no retrieved chunks"}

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
                        "rag_triad": rag_result,
                        "error": None,
                        "final_response": final_response,
                        "passed": turn_passed,
                    }
                )
                if has_more_turns:
                    time.sleep(_turn_cooldown_seconds(turn["expected_route"], actual_route))

        case_passed = bool(turn_outcomes) and all(t["passed"] for t in turn_outcomes)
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
        "error_turns": error_turns,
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
        "rag_triad_turns": len(rag_scores["faithfulness"]),
        "mean_rag_triad": {
            k: (sum(v) / len(v) if v else None) for k, v in rag_scores.items()
        }
        if judge
        else None,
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
    parser.add_argument("--no-judge", action="store_true", help="Skip OpenAI GEval and RAG triad scoring.")
    args = parser.parse_args()
    run(use_judge=not args.no_judge)


if __name__ == "__main__":
    main()
