# Nexus Project Handoff

[Confirmed] Nexus is a personal AI assistant for health and productivity.  
[Confirmed] Current focus: component-level evaluation and routing quality.  
[Confirmed] FastAPI is the backend; the frontend is static HTML, CSS, and JavaScript served by Node.  
[Confirmed] Supabase stores user records, memories, thread metadata, and authentication identities.  
[Confirmed] LangGraph routes each chat request to Health, Productivity, Both, or General.  
[Confirmed] Laya is the local classifier; Groq runs the fallback classifier and domain answer models.  
[Confirmed] The checked-in Laya weights are stored through Git LFS.  
[Confirmed] The golden dataset contains 1,400 training, 300 validation, and 300 test rows.  
[Confirmed] Current component evaluations cover Laya, retrieval, grounded answers, and tool selection.  
[Decision] Next: rerun the expanded Laya and 20-case tool evaluations, then improve pipeline/app-level tests.  

## 1. Project overview

[Confirmed] Nexus is a personal assistant with two data domains: **Health** (workouts, meals, sleep, and related history) and **Productivity** (tasks, habits, reflections, and related history). It also has a General route for ordinary queries that do not require personal records or domain actions.

[Confirmed] A **router** classifies the latest user message. It does not itself answer the user or call domain tools. Laya provides the first classification; when its top probability is less than 0.10 above the second-highest probability, Groq classifies the message using recent conversation context. The selected route then drives the graph.

```text
User message
  -> FastAPI authentication, message validation, input guard
  -> Laya probabilities
  -> top-score minus second-score margin
       -> margin < 0.10: Groq fallback classifier (with recent context)
       -> otherwise: accept Laya label
  -> Health agent | Productivity agent | both agents | General response
  -> domain tools / memory retrieval where applicable
  -> synthesis for Both, otherwise direct final response
  -> output secret/prompt-leak filter
```

[Confirmed] The General route skips the health/productivity agents and their retrieval tools. The request still passes through authentication and chat-thread/checkpoint persistence.

**Important implementation paths**

| Path | Purpose |
|---|---|
| [app/graph/routing.py](app/graph/routing.py) | Laya, margin threshold, Groq fallback, classifier prompt |
| [app/graph/graph.py](app/graph/graph.py) | Main LangGraph route and parallel Both flow |
| [app/graph/node.py](app/graph/node.py) | Agent nodes, tool loops, General response, finalization, synthesis |
| [app/agents/health_agent.py](app/agents/health_agent.py) | Health agent prompt and bound tools |
| [app/agents/productivity_agent.py](app/agents/productivity_agent.py) | Productivity agent prompt and bound tools |
| [app/main.py](app/main.py) | FastAPI endpoints, auth dependencies, guards, chat invocation |

## 2. Goals and success criteria

| Goal | Status / criterion |
|---|---|
| Route into `health`, `productivity`, `both`, or `general` | [Confirmed] Implemented in `app/graph/routing.py`. |
| Use Laya first and fall back when uncertain | [Decision] Margin threshold is 0.10; implementation is a strict `< 0.10` check. |
| Reduce reliance on fallback | [Decision] Project owner wants Laya to handle clear cases and Groq fallback to be rare. [Assumption/Unknown] No target fallback percentage has been set. |
| Classifier quality | [Confirmed] Current saved independent Laya evaluation: 79.7% accuracy on 300 validation rows. [Assumption/Unknown] No owner-approved minimum accuracy or per-label target is recorded. |
| Context-aware classification | [Confirmed] Production Groq fallback receives history; production Laya currently receives only latest message. [Decision] Evaluate Laya both without context and with context before adding context to its production call. |
| Runtime and cost | [Assumption/Unknown] No response-latency or dollar-cost targets are specified. |
| Dataset integrity | [Decision] Do not train or tune on `data/test.csv`; use it only for a final held-out comparison. |

## 3. Repository map and commands

### Key files

| Path | Purpose / status |
|---|---|
| `app/main.py` | FastAPI app and endpoints: `/health`, `/me`, `/chat`, `/logs`, `/threads`, and `/threads/{thread_id}/messages`. |
| `app/graph/` | LangGraph state, routing, graph, nodes, subgraphs, and history selection. |
| `app/agents/` | Health and Productivity agent prompts and tool binding. |
| `app/tools/` | Tool schemas and functions called by the agents. |
| `app/database/` | Supabase client and table/RPC operations. |
| `app/memory/memory.py` | SentenceTransformer embeddings and `match_memories` RPC wrapper. |
| `app/services/` | Authentication, thread ownership, checkpointer, input guard, output guard. |
| `UI/` | Browser app (`index.html`, `styles.css`, `app.js`), public Supabase auth configuration, and Node static server/API proxy. |
| `data/train.csv`, `data/validation.csv`, `data/test.csv` | Laya classification data. |
| `data/training_reports/` | Candidate selection, validation candidate, and held-out test reports. |
| `trained_model/` | Local Laya model files; `model.safetensors` is Git LFS tracked. |
| `evals/component_evals/` | Component evaluation code, small evaluation datasets, and private DB snapshot path. |
| `tests/` | Unit tests for history, tools, guards, wrappers, and memory embeddings. |
| `requirements.txt` | Python dependency names; versions are not pinned. |
| `langgraph.json` | LangGraph CLI graph target and `.env` path. |
| `implementation.md` | [Confirmed] Contains an older implementation plan whose phase statuses conflict with current code; do not use it as current status. |

[Confirmed] No root training notebook, dataset-generation script, `pyproject.toml`, or lockfile was found in this checkout. The root only contains the application notebook `app/graph/graph.ipynb`. Training appears to have been performed externally (the reports refer to Colab paths). [Assumption/Unknown] The original generation script, seed, and exact generation procedure may exist elsewhere but are not in this repository.

### Local setup and run commands

[Confirmed] No reproducible model-training command is available from this checkout because the training notebook/script is absent.

[Confirmed] The checked-out environment reports Python 3.11.15, Node 24.14.1, and uv 0.12.5. [Confirmed] `requirements.txt` does not pin package versions.

[Assumption/Unknown] No minimum CPU/GPU/RAM requirement is documented. The weight file is about 644 MB and the tokenizer about 34 MB; actual runtime memory requirements must be measured on the deployment target.

```powershell
uv venv --python 3.11
uv pip install --python .venv\Scripts\python.exe -r requirements.txt
uv run uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

In another terminal, from the repository root:

```powershell
node UI/server.js
```

[Confirmed] The UI server defaults to `http://127.0.0.1:4173` and proxies `/api/*` to `http://127.0.0.1:8000`. It accepts `UI_PORT` and `NEXUS_API_ORIGIN` overrides.

For unit tests:

```powershell
uv run pytest
```

[Assumption/Unknown] The test suite was not run while producing this handoff; treat the command as the repository's available test entry point, not evidence that all tests pass.

For component evaluation dependencies and commands, see [evals/component_evals/README.md](evals/component_evals/README.md). The main runner is:

```powershell
uv run python evals/component_evals/eval_components.py
```

[Confirmed] The current tool-selection evaluator calls Groq-backed domain agents and the OpenAI judge. This can incur API use. It captures model tool calls but does not execute real tools or write to Supabase.

### Environment configuration

[Confirmed] The code reads these variable names; this document deliberately contains no values:

- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY`
- `SUPABASE_SESSION_POOLER_URL`
- `GROQ_API_KEY`
- `OPENAI_API_KEY` (evaluation judge)
- `LANGSMITH_TRACING`, `LANGSMITH_API_KEY`, `LANGSMITH_PROJECT`
- `DAILY_USAGE_LIMIT_ENABLED`, `DAILY_USAGE_LIMIT`
- `LAYA_REVISION`

[Confirmed] Keep `.env` private. `UI/config.js` contains public browser-side Supabase configuration; never put the Supabase secret/service-role key there.

## 4. Models and integrations

### Laya routing model

[Confirmed] `app/graph/routing.py` loads `trained_model/` with `laya.Router`. It calls `request_router.predict` with the latest `user_message` and `ROUTING_QUESTIONS`, then reads `result["answers"]["request_type"]["probabilities"]`.

[Confirmed] The margin is `highest_probability - second_highest_probability`. If margin `< 0.10`, the request is sent to `groq_route`; otherwise the top Laya label is accepted. The threshold is hard-coded in `route()` and is not currently read from an environment setting.

[Confirmed] Groq uses `ChatGroq(model="openai/gpt-oss-20b", temperature=0, max_tokens=300, reasoning_effort="low", max_retries=2)`. `groq_route()` uses structured JSON output and the recent conversation history.

[Decision] Laya is the primary lightweight classifier; the Groq fallback is intended for ambiguous cases. “System 1” is the project owner's informal description of the fast classifier role, not a separate model API mode.

### Embeddings and memory retrieval

[Confirmed] `app/memory/memory.py` lazily loads `sentence-transformers/all-MiniLM-L12-v2`. It embeds memory text when storing and query text when retrieving. Retrieval calls Supabase RPC `match_memories` with `user_id`, `top_k`, and optional source types.

[Confirmed] This embedding model is separate from the Laya classifier. Do not add routing training examples to the memory embedding corpus as a substitute for classifier data.

### Agent tools

| Agent | Tools currently bound to the LLM |
|---|---|
| Health | `log_workout`, `log_meal`, `log_sleep`, `retrieve_health_data` |
| Productivity | `habit_tool`, `task_tool`, `complete_task`, `reflection_tool`, `retrieve_productivity_data` |

[Confirmed] `get_tasks` exists in `app/tools/productivity_tools.py`, but it is not bound in `get_productivity_agent()` and is commented out of the Productivity `ToolNode`; it is not currently an LLM-selectable tool.

### Evaluator judge

[Confirmed] `evals/component_evals/llm_judge.py` builds a cached DeepEval adapter using the OpenAI Responses API, defaults to `gpt-6-luna`, and reads `OPENAI_API_KEY`. `OPENAI_EVAL_MODEL` and `OPENAI_EVAL_MAX_OUTPUT_TOKENS` can override the defaults. It is used as the evaluator, not the app's response model.

## 5. Data and labeling

### Dataset verification

[Confirmed] The CSVs use `id,message,request_type,complexity,rationale`; the actual model evaluation code supplies only the message (plus serialized context in the context-specific set). `rationale` is not passed as Laya input.

| Split | Rows | Labels | Complexity counts |
|---|---:|---|---|
| Train | 1,400 | 350 each: health, productivity, both, general | low 492, medium 492, high 416 |
| Validation | 300 | 75 each | low 106, medium 103, high 91 |
| Test | 300 | 75 each | low 80, medium 98, high 122 |

[Confirmed] The test split is deliberately more high-complexity than train/validation. [Confirmed] No data-generation script, split seed, or scenario-family leakage audit is present in the checkout, so those process claims cannot be independently verified here.

### Owner-approved labeling policy

- [Decision] Health-themed habits, routines, reminders, plans, tasks, goals, and deadlines are `productivity` when the requested action is to create/manage them.
- [Decision] Reporting a completed workout, meal, or sleep event for logging/review is `health`.
- [Decision] `both` requires a real Health intent and a real Productivity intent. Two Health actions alone remain `health`; a health-themed habit alone is `productivity`.
- [Decision] General health knowledge and general productivity advice are `general` when they do not require user records or an action in Nexus.
- [Decision] Workout and meal plans are Health. A health-progress check is Health unless it explicitly needs a task, habit, reminder, or schedule action.
- [Decision] Context-only follow-ups are not valid independent classifier examples if production Laya receives only the latest message.
- [Confirmed] The current classifier prompt includes contextual follow-up handling for the Groq fallback, while Laya evaluation has separate independent and context-formatted modes.
- [Assumption/Unknown] The owner specifically needs to resolve the policy for capability questions such as “Can you track my sleep?” The classifier prompt currently classifies capability questions as General; the exact policy approval is not recorded in repo.
- [Decision] General health knowledge such as pre-run nutrition is `general` per later owner instruction; an earlier dataset brief had an example labeled Health. This conflict should stay visible during future dataset review.

### Known data quality risks

- [Confirmed] Synthetic rows are generated in a balanced-label dataset; no generation program is checked in for reproducible review.
- [Confirmed] Recent held-out test errors include mixed requests labeled `both` but predicted as Productivity or General. Review errors without using the test set to tune; the test report is already generated, so any further model changes require a newly reserved holdout for a fresh final claim.
- [Confirmed] Saved training metadata reports an in-sample calibration slice with near-99% accuracy, explicitly marked as not held out. Do not cite that as validation performance.
- [Assumption/Unknown] The intended family-level split and paraphrase separation cannot be checked without the dataset-generation script or family IDs.

## 6. Phased project plan

Statuses describe evidence in the present checkout, not an older roadmap document.

| Phase | Goal, deliverables, and exit criteria | Status |
|---|---|---|
| 1. Requirements and labeling policy | Agree on four labels, ambiguity rules, and examples. Exit: owner-reviewed policy and unresolved cases recorded. | [Decision] **In progress** — most rules are recorded above; capability questions and a few edge cases remain open. |
| 2. Golden dataset build | Build train/validation/test CSVs with a documented generator, seed, schema, class balance, and family-level split. | [Confirmed] **Partial** — all 2,000 rows exist, but generator/seed/leakage audit are absent. |
| 3. Dataset review and approval | Human review labels, especially `both`, general knowledge, and safety-related examples. Keep test isolated. | [Assumption/Unknown] **Partial / not verifiable** — CSVs and reports exist, but a complete approval record is absent. |
| 4. Laya baseline evaluation | Evaluate the untrained/base model before fine-tuning on validation and held-out data. | [Confirmed] **Partial** — current reports contain trained model results; a clean pre-training baseline report was not found. |
| 5. Laya fine-tuning | Train candidates and save the chosen model plus metadata. | [Confirmed] **Artifact complete; reproducibility partial** — `trained_model/` and reports exist, but no notebook/script used for training is in this checkout. |
| 6. Validation-based model/threshold tuning | Compare candidates and choose confidence policy only on validation data. | [Confirmed] **In progress** — code threshold is 0.10; no report showing a systematic threshold sweep was found. |
| 7. Fallback-rate analysis | Measure fallback rates by label, complexity, and context; assess latency and cost. | [Confirmed] **Partial** — Laya reports contain margin summaries, but no full production fallback latency/cost study was found. |
| 8. Final held-out test | Use test once after model and threshold are fixed. | [Confirmed] **Reported complete** — `data/training_reports/final_test_report.json` records 300 examples, 86.33% accuracy, 0.86265 macro-F1. [Assumption/Unknown] The repository cannot prove the test set was never consulted in earlier iterations. |
| 9. Integration into Nexus | Load local trained model; use Groq fallback only below margin threshold; route to agents. | [Confirmed] **Implemented** in `app/graph/routing.py` and graph nodes. |
| 10. Component-level evaluation | Separate Laya, retrieval, answer generation, tool selection; compare regressions. | [Confirmed] **In progress** — scripts and data are present; the context set and tool evaluator were recently expanded and need a fresh run. |
| 11. Pipeline/application regression evaluation | Test end-to-end routes, context, retrieval, tool effects, auth/user isolation, and failure behavior. | [Decision] **Not started** — component work should finish first. |
| 12. Prompt and integration improvement loop | Change prompts/integrations based on evaluation evidence and rerun same controlled suites. | [Decision] **Not started** — planned after initial evaluation baseline. |
| 13. Deployment | Deploy UI and backend separately or as reviewed architecture; verify model hosting and secrets. | [Decision] **Not started** — no deployment configuration/host files were found. |
| 14. Monitoring and iteration | Add production metrics, fallback and error monitoring, and reviewed data refresh process. | [Assumption/Unknown] **Not started / not evidenced** — no production monitoring plan is checked in. |

## 7. Current state, right now

- [Confirmed] The repository currently has separate component scripts for Laya, memory retrieval, answer generation, tool selection, a shared OpenAI judge, and an `eval_components.py` runner.
- [Confirmed] The context dataset currently contains 35 examples: 8 Health, 8 Productivity, 16 Both, and 3 General. It was expanded after the previous saved context score; rerun Laya context evaluation before citing a current score.
- [Confirmed] Tool selection now has 20 cases distributed 2–3 per primary tool. The current evaluator invokes the production Groq-backed agents and captures their calls without executing real tools. This newer version has not yet been run; the old 1-case DeepEval result does not validate it.
- [Confirmed] Answer evaluation has per-record checkpoints and skips transient OpenAI API/network errors; it can resume on rerun. The latest saved report has 23 scored cases out of 25; two existing habit rows were skipped because no memory context was found.
- [Confirmed] New `habit_tool` and `reflection_tool` writes now call `store_memory`; historical DB records are not backfilled by that code change.
- [Confirmed] No long-running evaluation or training job was active during inspection.
- [Confirmed] The working tree is dirty: modified `.gitignore`, `app/graph/routing.py`, `app/tools/productivity_tools.py`, `requirements.txt`, Python bytecode files; deleted `evals/classification_eval.py`; and untracked `.deepeval/` and `evals/component_evals/`. Do not overwrite or discard these owner changes. `HANDOFF.md` is being added in this task.
- [Confirmed] Current branch is `main`, at `9d12c5a`, shown as matching `origin/main` at inspection time. The model weight is LFS-tracked.

**Most important next step** [Decision]: run the expanded Laya-context and actual 20-case tool-selection evaluations, inspect per-example misses, then begin pipeline-level regression design. Keep the test split out of tuning.

## 8. Decisions log

| Decision | Reason / current implementation |
|---|---|
| [Decision] Four router classes: health, productivity, both, general. | Needed to route domain actions and handle non-record questions. |
| [Decision] Health-themed routine/goal/reminder is Productivity; a completed health event is Health. | Classify by requested action rather than topic alone. |
| [Decision] `both` requires actual work in both domains. | Avoid routing based on a passing mention of another domain. |
| [Decision] Laya is primary; call Groq when top-two probability margin is below 0.10. | Code uses strict `< 0.10`. |
| [Decision] Laya context support will be evaluated separately before production context changes. | Current Laya path receives only latest message; Groq receives context. |
| [Decision] Manual UI health/productivity forms call backend `/logs`; chat actions go through agent tools. | Both paths ultimately store records in Supabase; backend `/logs` also stores a memory entry. |
| [Decision] Per-user chat uses stable thread IDs and checkpointer state; new chat creates a new ID. | UI sends its selected thread ID; backend checks ownership before use. |
| [Decision] Keep daily usage gate present but disabled until later. | Code defaults `DAILY_USAGE_LIMIT_ENABLED` to false and limit to 15. |
| [Decision] User message maximum is 1,000 characters. | Pydantic validates `ChatRequest.message`; UI also checks length. |
| [Decision] Do not expose a manual task-completion control in chat UI; show pending task information. | This was explicitly requested by owner. |
| [Assumption/Unknown] Dates for historical records may use local date conventions. | Date/timezone behavior is not fully documented. |

## 9. Open questions and risks

1. **[Assumption/Unknown] Capability intents:** Should “Can you track my sleep?” be General (capability question) or Health (an implied request to begin tracking)? Establish one labeling rule and add examples.
2. **[Assumption/Unknown] Medical queries:** Current prompts and routing text treat generic symptom questions as General and health agent restricts medical advice. Confirm whether all medical questions without logging/retrieval should stay General.
3. **[Confirmed] Test-set governance:** A final test report exists. Don’t use the test errors to tune the current model; reserve a new holdout if any tuning was based on the old test results.
4. **[Confirmed] Dataset reproducibility:** Generator, seed, paraphrase-family IDs, and review record are absent from checkout.
5. **[Confirmed] Context evaluation sample:** 35 examples remain small; after expansion, rerun. One historical both example was not enough to support the old context metrics.
6. **[Confirmed] Tool evaluation validity:** New evaluator calls real model-bound agents, but the task-completion path uses a synthetic retrieval fixture. Results show tool choice for those scenarios, not database correctness or end-to-end graph behavior.
7. **[Confirmed] Memory indexing:** Old habits/reflections can remain absent from `memories`; new tool writes do not backfill old rows. A reviewed one-time backfill may be needed.
8. **[Confirmed] Retrieval reporting:** Previous retrieval reports aggregate results; inspect or add per-record retrieval detail before deciding which exact workout records were missed.
9. **[Confirmed] Laya confidence:** Calibration metadata includes an in-sample slice with near-perfect accuracy but explicitly says it is not held-out. Confidence may be poorly calibrated on unseen user language.
10. **[Confirmed] Current tool invocation scope:** the domain tool evaluator does not run `ToolNode` or mutate Supabase; it cannot verify DB side effects, permissions, or graph retry behavior.
11. **[Confirmed] UI chat deletion:** the sidebar “delete” action hides a thread locally in `localStorage`; there is no backend thread-delete route. It does not delete stored thread/checkpoint data.
12. **[Confirmed] Deployment:** model weights are about 644 MB and LFS-tracked; no hosting plan/configuration is in the repository. Decide model hosting and frontend/backend deployment before production release.
13. **[Confirmed] Dependency reproducibility:** `requirements.txt` is unpinned and there is no project lockfile; local Python version is verified, but exact dependency set is not reproducible from a lock.
14. **[Confirmed] Model metadata mismatch:** selected-candidate report says 8 epochs, while embedded `trained_model/rl_agent_config.json` top-level training metadata says 4 epochs completed and 15,987 updates. Confirm whether this describes different training stages or inconsistent metadata before retraining/reproducing.
15. **[Assumption/Unknown] Daily-limit database objects:** application calls `increment_daily_usage` only when enabled; SQL definition/table migration is not in the repository files inspected.

## 10. Rules of engagement for the next agent

### Must not

- [Decision] Never use `data/test.csv` or its error examples for training, prompt tuning, threshold tuning, or selecting a candidate.
- [Decision] Never pass `rationale` to Laya as an input feature.
- [Decision] Do not change label definitions or owner-approved policy without asking the owner.
- [Decision] Do not add routing examples to the embedding model as a replacement for classifier training.
- [Decision] Never place `.env` values, tokens, database rows, personal data, or secret keys in source control or handoff material.
- [Confirmed] Treat `evals/component_evals/database_snapshot_user_2.json` as private local data; it is Git-ignored. Do not copy its contents into public artifacts.
- [Confirmed] Avoid discarding the dirty working tree or deleting untracked files; inspect changes before any cleanup.

### May change with normal review

- [Decision] Evaluation scripts and synthetic component datasets may be expanded, provided the held-out test remains untouched.
- [Decision] Improve answer prompts and component integrations only with before/after evaluation evidence.
- [Decision] Add deterministic tests for validation, user isolation, prompt/output guards, and thread handling.
- [Confirmed] Update tools to maintain memory indexing, but include a migration/backfill plan for already-existing records.

### Recording changes

- [Decision] Record dataset schema/labels, split method, counts, seed, and review status in a versioned README.
- [Decision] Save model selection from validation and use test once for final reporting. Preserve the model and report together.
- [Decision] For every prompt/integration change, rerun the same evaluation version and summarize per-label/metric deltas, skipped cases, provider errors, and model identifiers.

## 11. Suggested first tasks

1. **[Decision] Refresh the component baseline.** Run `uv run python evals/component_evals/eval_components.py --only laya --only tools`. Confirm the context report has 35 examples and the tool report has 20 cases, 2–3 per primary tool. Do not infer a general result from one class or one tool.
2. **[Decision] Review routing failures on validation/context data.** Group by expected label and error pattern; focus on Both vs Productivity/General. Do not use test errors for tuning.
3. **[Decision] Fix memory indexing for historical records.** First verify current DB rows and matching memory IDs; then plan an idempotent, user-filtered backfill for habits/reflections. Do not run a blind bulk write.
4. **[Decision] Improve retrieval diagnostics.** Save per-record ID, expected query, rank/miss, and indexed status to an ignored report so the workout misses can be investigated.
5. **[Decision] Design pipeline-level regression cases.** Exercise route → agent → tool selection/result → synthesis, including no-write/General cases, using mocks or isolated DB fixtures.
6. **[Decision] Resolve policy questions and dataset provenance.** Approve capability and medical/general boundaries; document generation method and paraphrase family split.
7. **[Decision] Revisit train/test status before any further fine-tuning.** The old held-out report is already available; if it has informed changes, establish a new uncontaminated test set.
8. **[Decision] Decide deployment architecture.** Confirm a backend host that can load the model artifact, a frontend host, secret handling, and LFS/model retrieval approach before configuring deployment.

## 12. Glossary

| Term | Meaning |
|---|---|
| **Nexus** | [Confirmed] The personal health/productivity assistant in this repository. |
| **Router** | [Confirmed] Classifier that chooses one route for a user message. |
| **Laya** | [Confirmed] The local Convai Innovations model loaded from `trained_model/` for four-way routing. |
| **Groq fallback** | [Confirmed] Groq-hosted `openai/gpt-oss-20b` classifier called when Laya's top-two margin is below 0.10. |
| **Margin** | [Confirmed] Highest class probability minus the second-highest class probability. |
| **Golden dataset** | [Confirmed] Labeled messages treated as reference examples for training or evaluation. |
| **Complexity** | [Confirmed] Dataset metadata `low`, `medium`, or `high`; rationale describes why the example has that difficulty. |
| **System 1** | [Decision] Owner's shorthand for the fast, probability-returning Laya router role. |
| **Embedding** | [Confirmed] Numeric vector for text, generated here by MiniLM and used for semantic memory search. |
| **Memory index** | [Confirmed] Supabase `memories` table used by the `match_memories` vector-search RPC. |
| **RAG triad** | [Confirmed] Faithfulness, answer relevance, and contextual relevance metrics used for grounded answer evaluation. |
| **Thread ID** | [Confirmed] Stable per-chat identifier passed to LangGraph's Postgres checkpointer and associated with an owner in Supabase. |
| **Checkpoint** | [Confirmed] Persisted LangGraph state that lets a thread continue its prior conversation. |
| **LFS** | [Confirmed] Git Large File Storage; `trained_model/model.safetensors` is tracked through LFS. |

## Verification log

### Inspected

- [Confirmed] `app/graph/routing.py`, `app/graph/graph.py`, `app/graph/node.py`, `app/graph/state.py`, `app/graph/subgraph_state.py`, `app/graph/subgraphs.py`, `app/graph/history.py`.
- [Confirmed] `app/agents/health_agent.py`, `app/agents/productivity_agent.py`, `app/tools/health_tools.py`, `app/tools/productivity_tools.py`.
- [Confirmed] `app/main.py`, `app/services/input_guard.py`, `app/services/output_guard.py`, `app/services/auth.py`, `app/services/checkpointer.py`, `app/services/threads.py`, `app/memory/memory.py`, `app/database/db.py`.
- [Confirmed] `requirements.txt`, `langgraph.json`, `.gitignore`, `.gitattributes`, root `README.md`, `implementation.md`, `UI/server.js`, `UI/config.js`, frontend route/thread/auth references in `UI/app.js`.
- [Confirmed] All three dataset CSVs were counted without printing their row contents; selected model/test report summary and model artifact metadata were inspected.
- [Confirmed] Evaluation README/scripts, context dataset, tool cases, answer and retrieval aggregate reports were inspected. The private DB snapshot contents were not copied into this document.
- [Confirmed] Git status, recent commit history, LFS file list, Python/Node/uv versions, and repository file tree were inspected.

### Commands and checks

- [Confirmed] Used PowerShell `Get-ChildItem`, `Get-Content`, `rg --files`, `rg`, `git status --short`, `git log -8 --oneline --decorate`, `git lfs ls-files`, and `git check-ignore` for repository inspection.
- [Confirmed] Used Python read-only scripts to count CSV labels/complexities and inspect report/model metadata keys and sizes; no dataset row text or credentials were added to the handoff.
- [Confirmed] Python: `Python 3.11.15`; Node: `v24.14.1`; uv: `0.12.5`.
- [Assumption/Unknown] No test suite, Laya eval, database retrieval eval, or model API call was run while creating this document.

### Not verified

- [Assumption/Unknown] Current live Supabase contents, schema/RLS policies, and SQL functions, because this handoff pass did not query Supabase.
- [Assumption/Unknown] API key validity, Groq/OpenAI availability, LangSmith tracing status, and whether the current model API accounts have quota.
- [Assumption/Unknown] Training notebook/script and dataset generation seed, because none was found in this checkout.
- [Assumption/Unknown] Whether there are separate deployment files or training assets outside this repository.
