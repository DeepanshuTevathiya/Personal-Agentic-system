# Nexus component evaluations

Run commands from the repository root. Each component has its own script, and
`eval_components.py` can run the full suite in order.

## Components

- **Laya routing** (`laya_eval.py`): measures exact label accuracy, per-label
  recall, confusion matrix, and fallback-margin frequency. It runs once on
  independent messages and once on the small context-plus-latest-message set.
- **Memory retrieval** (`memory_retrieval_eval.py`): compares live, user-filtered
  memory search against the local database snapshot. Reports index coverage,
  recall@k, and MRR separately, so missing indexing is visible.
- **Answer generation** (`answer_generation_eval.py`): generates answers from
  actual retrieved records with the production agent prompt and app LLM, then
  scores faithfulness, answer relevance, and contextual relevance using
  DeepEval. Reports only aggregate scores and case counts.
- **Tool selection** (`tool_selection_eval.py`): compares reviewed expected and
  actual tool calls from the production Groq-backed domain agents using
  DeepEval's `ToolCorrectnessMetric`. Its 20 labeled cases cover all nine
  tools bound to the agents, with two or three primary examples per tool. The
  evaluator captures tool calls but does not execute real tools or write to DB.
  Task-completion cases provide a small fake lookup result so the agent can
  select `complete_task` without reading or changing a real task.

The DB-backed components read `database_snapshot_user_2.json` as the reference
set and call the live memory retriever with a user ID. That snapshot is private
and Git-ignored; refresh it when the database changes. Answers and judge prompts
may contain personal data, so use only your own authorized export and API keys.

## LLM judge

`llm_judge.py` provides one cached DeepEval adapter using the OpenAI Responses
API. It reads `OPENAI_API_KEY` from the environment or the project `.env` file.
The default model is `gpt-6-luna`; set `OPENAI_EVAL_MODEL` to override it. The
adapter uses low reasoning effort and a bounded output budget. It is only used
for judging, not as the app's response model. Keep evaluation packages out of
production dependencies.

Install the evaluation-only packages if needed:

    uv pip install deepeval openai

## Commands

Run all four components (Laya runs both datasets):

    uv run python evals/component_evals/eval_components.py

Run one component only:

    uv run python evals/component_evals/eval_components.py --only laya
    uv run python evals/component_evals/eval_components.py --only memory
    uv run python evals/component_evals/eval_components.py --only answers
    uv run python evals/component_evals/eval_components.py --only tools

Run several selected components in sequence:

    uv run python evals/component_evals/eval_components.py --only memory --only answers --user-id 2 --limit-per-source 1

Answer evaluation saves progress after every fully scored record. On transient
OpenAI/API errors, it records that case as skipped and continues. A rerun with
the same snapshot and settings resumes completed cases and leaves skipped ones
alone. Add `--retry-failed` to retry skips, or `--restart-answers` to begin the
answer evaluation again from the first record.

Use `--limit-per-source 1` for a small DB-backed smoke run; omit it to include
all rows in the local snapshot. Results are saved under
`evals/component_evals/results/`.

## Dataset cautions

`laya_context.csv` and `tool_selection_cases.json` are initial evaluation
sets, not reliable estimates of production performance. Review labels and add
representative, anonymized examples before comparing prompt or model changes.
Reserve a separate held-out set for final comparisons. Deterministic checks
such as user isolation and guardrails should remain ordinary automated tests,
not LLM-judge metrics.
