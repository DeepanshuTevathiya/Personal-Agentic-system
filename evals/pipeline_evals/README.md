# Nexus Pipeline Evaluations

Tests the integrated Nexus pipeline end-to-end without touching live Supabase or Postgres.

## Suites
- **Deterministic checks (`deterministic_checks.py`):** Offline `FastAPI TestClient` and node checks covering auth (`401`), cross-user thread isolation (`404`), prompt-injection blocking (`400`), input validation (`422`), daily rate limiting (`429`), `/logs` user isolation & indexing, `reset_results` stale-state clearing, and `output_guard` across all 3 graph exit paths (`general_node`, `finalize_single_domain`, `synthesis_node`).
- **End-to-end graph evaluation (`e2e_pipeline_eval.py`):** Runs 15 scenarios (17 turns, including 2-turn context flows) through the real compiled LangGraph (`Laya` + `Groq` + `rerank_memories` + `MemorySaver` + `ToolNode`) against a seeded in-memory `FakeStore`. Scores route accuracy, exact DB/memory side effects, user isolation, response hygiene, `GEval` quality, and the RAG triad (`Faithfulness`, `AnswerRelevancy`, `ContextualRelevancy`) on retrieval turns. Errors are caught per scenario so one failure never aborts the rest of the run.

## Commands

Run both suites:
```powershell
uv run python evals/pipeline_evals/eval_pipeline.py
```

Run only offline deterministic checks (fast, no LLM calls):
```powershell
uv run python evals/pipeline_evals/eval_pipeline.py --only deterministic
```

Run only end-to-end graph scenarios (with or without the OpenAI judge):
```powershell
uv run python evals/pipeline_evals/eval_pipeline.py --only e2e
uv run python evals/pipeline_evals/eval_pipeline.py --only e2e --no-judge
```

