"""Exercise the real domain agents and judge their selected tools without DB writes."""
from __future__ import annotations

import json
import sys
from pathlib import Path

from llm_judge import get_llm_judge

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))
EVAL_DIR = ROOT / "evals" / "component_evals"
CASES_FILE = EVAL_DIR / "tool_selection_cases.json"
RESULTS = EVAL_DIR / "results"


def _tool_calls(message, ToolCall) -> list:
    """Convert LangChain's actual model tool calls into DeepEval test calls."""
    return [
        ToolCall(name=call["name"], input_parameters=call.get("args", {}))
        for call in getattr(message, "tool_calls", [])
    ]


def _run_agent_case(case: dict, LLMTestCase, ToolCall) -> tuple:
    """Invoke the bound production agent, but never execute its real tools."""
    from langchain_core.messages import HumanMessage, SystemMessage, ToolMessage
    from app.agents.health_agent import HEALTH_SYSTEM_PROMPT, get_health_agent
    from app.agents.productivity_agent import PRODUCTIVITY_SYSTEM_PROMPT, get_productivity_agent

    if case["domain"] == "health":
        agent = get_health_agent()
        system_prompt = HEALTH_SYSTEM_PROMPT
    else:
        agent = get_productivity_agent()
        system_prompt = PRODUCTIVITY_SYSTEM_PROMPT

    messages = [system_prompt, HumanMessage(content=case["input"])]
    model_response = agent.invoke(messages)
    selected = _tool_calls(model_response, ToolCall)
    mock_lookup = case.get("mock_task_lookup")

    # Completing a task requires first retrieving its source_id. Return a fake
    # fixture result to the model instead of calling Supabase or any write tool.
    if mock_lookup and model_response.tool_calls:
        messages.append(model_response)
        for call in model_response.tool_calls:
            if call["name"] == "retrieve_productivity_data":
                fixture = [{
                    "source_type": "tasks",
                    "source_id": mock_lookup["source_id"],
                    "content": (
                        f"Task: {mock_lookup['title']}. Source ID: "
                        f"{mock_lookup['source_id']}. Status: {mock_lookup['status']}."
                    ),
                }]
                messages.append(ToolMessage(
                    name=call["name"],
                    tool_call_id=call["id"],
                    content=json.dumps(fixture),
                ))
        model_response = agent.invoke(messages)
        selected.extend(_tool_calls(model_response, ToolCall))

    actual_output = (
        str(model_response.content)
        or "Selected tools: " + ", ".join(call.name for call in selected)
    )
    expected = [
        ToolCall(name=call["name"], input_parameters=call.get("input_parameters", {}))
        for call in case["expected_tools"]
    ]
    return LLMTestCase(
        input=case["input"],
        actual_output=actual_output,
        tools_called=selected,
        expected_tools=expected,
    ), selected


def run() -> dict:
    """Run all labeled prompts through Groq-backed agents and score selection and parameters."""
    from deepeval.metrics import ToolCorrectnessMetric
    from deepeval.test_case import LLMTestCase, ToolCall, ToolCallParams

    cases = json.loads(CASES_FILE.read_text(encoding="utf-8"))
    if not cases:
        raise ValueError("No tool selection cases found.")

    # Each of the nine production-bound tools has at least two primary examples.
    expected_tools = [item["name"] for case in cases for item in case["expected_tools"]]
    targets = {
        "log_workout", "log_meal", "log_sleep", "retrieve_health_data",
        "habit_tool", "task_tool", "complete_task", "reflection_tool",
        "retrieve_productivity_data",
    }
    missing = targets - set(expected_tools)
    if missing:
        raise ValueError(f"Tool dataset does not cover: {sorted(missing)}")
    primary_counts = {
        name: sum(bool(case["expected_tools"]) and case["expected_tools"][-1]["name"] == name for case in cases)
        for name in targets
    }
    if any(count < 2 for count in primary_counts.values()):
        raise ValueError(f"Expected at least two primary cases per tool, got {primary_counts}")

    judge = get_llm_judge()
    metric = ToolCorrectnessMetric(
        model=judge,
        evaluation_params=[ToolCallParams.INPUT_PARAMETERS],
        include_reason=True,
    )
    outcomes = []
    for index, case in enumerate(cases, start=1):
        test_case, actual_calls = _run_agent_case(case, LLMTestCase, ToolCall)
        metric.measure(test_case)
        outcomes.append({
            "id": case["id"],
            "domain": case["domain"],
            "expected_tools": [item.name for item in test_case.expected_tools],
            "actual_tools": [item.name for item in actual_calls],
            "score": float(metric.score),
            "reason": metric.reason,
        })
        print(f"Tool selection: {index}/{len(cases)} cases scored")

    report = {
        "cases": len(cases),
        "no_tool_clarification_cases": sum(not case["expected_tools"] for case in cases),
        "enforced_params": ["input_parameters"],
        "tool_case_counts": {
            # Count the primary action; completion cases also expect a lookup call.
            name: primary_counts[name] for name in sorted(targets)
        },
        "mean_score": sum(item["score"] for item in outcomes) / len(outcomes),
        "passed_cases": sum(item["score"] >= metric.threshold for item in outcomes),
        "judge_model": judge.get_model_name(),
        "results": outcomes,
    }
    RESULTS.mkdir(parents=True, exist_ok=True)
    output = RESULTS / "tool_selection.json"
    output.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps({key: value for key, value in report.items() if key != "results"}, indent=2))
    print(f"Detailed tool-selection report saved to {output}")
    return report
