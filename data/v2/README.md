# Nexus Routing Dataset v2 (`data/v2/`)

Reproducibly generated balanced routing dataset covering both **independent** single-turn queries and **context-dependent** multi-turn follow-ups across `low`, `medium`, and `high` complexity. The original `data/train.csv`, `data/validation.csv`, and `data/test.csv` were left untouched.

## Schema
`id,context,message,request_type,complexity,rationale`

- `context`: `""` for independent queries; prior turns (`User: ... Assistant: ...`) for context queries.
- `request_type`: one of `health`, `productivity`, `both`, `general`.
- When `context` is non-empty, format model input identically to `evals/component_evals/laya_eval.py`:
  ```text
  Conversation context (older turns first):
  {context}

  Latest user message:
  {message}
  ```

## Split Counts (`SEED = 20261208`)

| Split | Total | Per Label (`health`/`productivity`/`both`/`general`) | Independent / Context per Label | Complexity (`low`/`medium`/`high`) |
|---|---:|---|---|---|
| `train.csv` | 2,000 | 500 each | 340 / 160 | 565 / 689 / 746 |
| `validation.csv` | 400 | 100 each | 68 / 32 | 120 / 140 / 140 |
| `test.csv` | 400 | 100 each | 68 / 32 | 82 / 140 / 178 |

Includes post-action anaphoric follow-ups (e.g., `"Tell me the tasks due on that same day"`, `"How many hours did I sleep that same night?"`) across all splits (`132` in train, `26` in validation, `31` in test).

## Leakage Prevention & Mixing
- **Disjoint scenario pools:** Workouts, meals, tasks, habits, reflections, projects, general topics, and hard traps are partitioned across `train`, `validation`, and `test`.
- **Canonical deduplication:** Rejects exact duplicates, wrapper-only variants (`"Hey Nexus, ..."`, `", thanks."`), and any overlap with `evals/component_evals/laya_context.csv` or the original `data/test.csv`.
- **Shuffled & interleaved:** Categories and independent/context modes are thoroughly mixed (`max_consecutive_same_label = 2`).

## Regenerate
```powershell
uv run python data/v2/generate_dataset.py
```

