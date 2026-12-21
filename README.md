# Arc

**A personal AI chief of staff that turns one line notes into structured health and productivity tracking.**

[![License: MIT](https://img.shields.io/badge/License-MIT-759b56.svg)](./LICENSE)
[![Python 3.11](https://img.shields.io/badge/Python-3.11-3776AB.svg)](./backend/Dockerfile)
[![LangGraph](https://img.shields.io/badge/Orchestration-LangGraph-1C3C3C.svg)](https://www.langchain.com/langgraph)
[![FastAPI](https://img.shields.io/badge/Backend-FastAPI-009688.svg)](https://fastapi.tiangolo.com/)

**Live App:** [arc-cos.vercel.app](https://arc-cos.vercel.app/)

---

## 🎬 Demo Video

https://drive.google.com/file/d/1bqRKZcHYTIdtBiAqEfFrXqCXBD5lrCrn/view?usp=sharing

![Dashboard](docs/dashboard.png)
![Auth Landing](docs/landing.png)

---

## 💡 What Is Arc

Most people stop tracking their habits because workouts, meals, sleep, and tasks live in separate apps. Filling out manual forms across four tools every day creates friction, and disconnected logs hide how recovery affects daily output. Arc replaces multi app data entry with a single chat interface backed by structured database tables. You type one casual sentence about your day, and Arc logs every detail and builds your weekly progress view automatically.

---

## ✍️ Example

Type one sentence in chat:

> "Slept 6 hours, ran 3 km, finished the API report"

Arc processes this single message across multiple agents in parallel:

| Domain | Action Taken | Saved Destination |
| :--- | :--- | :--- |
| Health | Logs `6` hours of sleep | `sleep_logs` table |
| Health | Logs a running workout (`3 km`) | `workouts` table |
| Productivity | Marks or logs `"finished the API report"` | `tasks` table |
| Weekly View | Updates the 7 day activity strip and totals | Live dashboard (`This week`) |

---

## ✨ Key Features

* **Single line multi domain logging:** Record workouts, meals, sleep, tasks, habits, and reflections from natural language.
* **Parallel domain execution:** Health and productivity subgraphs run concurrently when a message spans both domains.
* **Hybrid fast routing:** A custom local classifier routes clear intents in milliseconds and escalates ambiguous inputs to an LLM.
* **Persistent memory and threads:** PostgreSQL checkpoints save full conversations while semantic retrieval recalls relevant user history.
* **Live weekly dashboard:** Track 7 day and 30 day totals, activity streaks, and structured logs alongside the chat.
* **Real time streaming:** Replies stream word by word over Server Sent Events (`SSE`).
* **Safety guardrails and quotas:** Input injection screening, output prompt leak filtering, and configurable daily usage limits protect every turn.

---

## 🏗️ Architecture

```mermaid
flowchart LR
    U[User Message] --> IG[Input Guard & Daily Usage Check]
    IG --> R{Laya System 1 Router}
    R -- "Margin >= 0.10" --> D{Route Label}
    R -- "Margin < 0.10" --> GF[Groq GPT OSS 20B Fallback]
    GF --> D
    D -- "General" --> GEN[General Node]
    D -- "Health" --> HS[Health Subgraph]
    D -- "Productivity" --> PS[Productivity Subgraph]
    D -- "Both" --> PAR[Parallel Dispatch]
    PAR --> HS2[Health Subgraph]
    PAR --> PS2[Productivity Subgraph]
    HS2 --> SYN[Synthesis Node]
    PS2 --> SYN
    HS --> FIN[Finalize Node]
    PS --> FIN
    GEN --> OG[Output Guard]
    FIN --> OG
    SYN --> OG
    OG --> SSE[SSE Stream to UI]
    OG --> PG[(PostgreSQL Checkpointer & Supabase Tables)]
```

### Core Components

* **Input guard:** Screens incoming messages for prompt injection attempts and enforces optional daily request quotas before running the graph.
* **Laya System 1 router:** A custom fine tuned local classifier (`trained_model/`) that sorts messages into four labels (`Health`, `Productivity`, `Both`, `General`) in milliseconds.
* **Groq GPT OSS 20B fallback:** Triggers structured LLM classification only when the local router confidence margin is below `0.10`.
* **LangGraph subgraphs:** Isolated `health_subgraph` and `productivity_subgraph` workflows, each scoped to its own tools and recent domain history.
* **Synthesis:** Merges parallel health and productivity outputs into one unified, readable response when a request spans both areas.
* **Postgres checkpointing:** Uses `PostgresSaver` over the Supabase session pooler so users can switch, list, and resume threads across sessions.
* **Semantic memory and reranker:** Indexes entries with `all-MiniLM-L12-v2` embeddings and reranks candidates with `ms-marco-MiniLM-L-6-v2` cross encoder scoring.
* **Output guard:** Filters outgoing model responses against registered system prompts to prevent system prompt leaks.
* **Live dashboard:** Reads structured records and credit counts from FastAPI endpoints to keep chat and weekly progress cards synchronized.

---

## 🛠️ Tech Stack

| Layer | Technology |
| :--- | :--- |
| Backend API | FastAPI, Uvicorn, Python 3.11 |
| Agent Orchestration | LangGraph, LangChain |
| Primary LLM | Groq (`openai/gpt-oss-20b`) |
| Intent Router | Custom trained `laya` System 1 classifier |
| Memory & Reranking | `sentence-transformers/all-MiniLM-L12-v2`, `cross-encoder/ms-marco-MiniLM-L-6-v2` |
| Database & Auth | Supabase Auth (JWT), PostgreSQL (`PostgresSaver`) |
| Frontend | HTML, CSS, Vanilla JavaScript, Marked, DOMPurify |
| Deployment | Vercel (Frontend), Azure Container Apps & GHCR (Backend) |
| Evaluations | DeepEval, OpenAI Judge (`gpt-6-luna`), `pytest` |

---

## 📊 Evals

All saved evaluation reports live under [`evals/`](./evals). Results below reflect the latest saved runs in `evals/**/results/*.json`.

| Tier | Evaluation Suite | Metric Name | Score | Test Cases |
| :--- | :--- | :--- | :--- | :--- |
| Routing | Laya Independent | Exact Accuracy / Macro F1 | `98.16%` / `0.9817` | `272` |
| Routing | Laya Context | Exact Accuracy / Macro F1 | `79.69%` / `0.7967` | `64` |
| Component | Memory Retrieval | Recall@3 (All / Indexed) & MRR | `84.0%` / `100.0%` (`0.8492` MRR) | `25` |
| Component | Answer Generation | Faithfulness / Answer Relevancy | `1.00` / `0.9457` | `23` scored (`2` skipped) |
| Component | Tool Selection | `ToolCorrectnessMetric` Pass Rate | `17 / 24` passed (`0.5694` mean) | `24` (`21` tool, `3` no tool) |
| Pipeline | Deterministic Checks | Offline Guard & API Checks | `100%` (`8 / 8` passed) | `8` |
| Pipeline | End to End Graph | Scenario Pass Rate / Route Accuracy | `87.5%` / `100%` (`0.8667` judge) | `16` scenarios (`18` turns) |
| End to End | Application Eval | Overall Pass Rate (`>= 0.70` threshold) | `76.47%` (`1.00` toxicity score) | `17` |

Run evaluations from the repository root with `uv`:

```powershell
uv run python evals/component_evals/eval_components.py
uv run python evals/pipeline_evals/eval_pipeline.py
uv run python evals/application_evals/eval_application.py
```

---

## 📁 Project Structure

```text
.
├── backend/                # FastAPI server, LangGraph agents, router, memory, and Dockerfile
│   ├── app/                # Application modules (agents, database, graph, memory, services)
│   ├── trained_model/      # Saved Laya System 1 intent router weights and labels
│   ├── .env.example        # Environment variable template for backend configuration
│   └── requirements.txt    # Python runtime dependencies
├── frontend/               # Static HTML, CSS, JavaScript UI, and local proxy server
├── evals/                  # Component, pipeline, and end to end application evaluation suites
├── tests/                  # Unit tests for daily credits and general overview behavior
├── docs/                   # Guides and documentation assets (screenshots placeholder target)
├── .github/workflows/      # GitHub Actions workflow to build and push backend Docker images
└── LICENSE                 # MIT license file
```

---

## 🚀 Getting Started

### Prerequisites

* Python `3.11` (with `uv` or `pip`)
* Node.js (to run the local static UI proxy server)
* A Supabase project (Auth, Postgres tables, and session pooler connection string)
* A Groq API key

### 1. Clone the repository

```powershell
git clone https://github.com/DeepanshuTevathiya/Personal-Agentic-system.git
cd Personal-Agentic-system
```

### 2. Configure environment variables

Copy [`backend/.env.example`](./backend/.env.example) to `.env` inside `backend/` (or the repo root) and set these variables:

* `SUPABASE_URL`: Your Supabase project URL
* `SUPABASE_SECRET_KEY`: Your Supabase service role key
* `SUPABASE_SESSION_POOLER_URL`: PostgreSQL session pooler URI for LangGraph checkpointing
* `GROQ_API_KEY` and `GROQ_API_KEY_2`: Groq API keys for LLM inference
* `CORS_ORIGINS`: Comma separated allowed frontend origins (default includes `http://127.0.0.1:4173,http://localhost:4173`)
* `DAILY_USAGE_LIMIT_ENABLED`: Set `true` or `false` to toggle daily request caps
* `DAILY_USAGE_LIMIT`: Daily credit limit per user (default `15`)
* `OPENAI_API_KEY`: Optional key used only when running DeepEval LLM judge suites

### 3. Database setup

Create the required tables (`workouts`, `meals`, `sleep_logs`, `tasks`, `habits`, `reflections`, `memories`, `daily_usage`, `threads`) and the `increment_daily_usage` RPC function in Supabase.

> **TODO:** Add a `schema.sql` setup script to the repository for one click Supabase table provisioning.

### 4. Run the backend

```powershell
cd backend
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

### 5. Run the frontend

In a separate terminal from the repository root:

```powershell
node frontend/server.js
```

Open `http://127.0.0.1:4173` in your browser. Update `frontend/config.js` with your own Supabase URL and publishable anon key if pointing to a new project.

---

## 🔌 API Endpoints

All endpoints except `/health` require a valid Supabase Bearer token in the `Authorization` header.

| Method | Path | Description |
| :--- | :--- | :--- |
| `GET` | `/health` | Health check returning service status |
| `GET` | `/me` | Returns authenticated user info and daily credit usage |
| `POST` | `/chat` | Runs the LangGraph workflow and returns the full response JSON |
| `POST` | `/chat/stream` | Streams assistant reply tokens live over Server Sent Events (`SSE`) |
| `GET` | `/logs` | Retrieves semantically reranked health or productivity logs (`limit` `1` to `20`) |
| `POST` | `/logs` | Directly inserts a workout, meal, sleep, task, habit, or reflection entry |
| `GET` | `/threads` | Lists conversation threads belonging to the authenticated user |
| `GET` | `/threads/{thread_id}/messages` | Fetches saved message history from Postgres checkpoints for an owned thread |

---

## 🗺️ Roadmap

* **Tool validation guardrail:** Validate agent tool arguments and payloads deterministically before database execution.
* **Checkpoint retention and cleanup:** Add scheduled pruning for old PostgreSQL conversation checkpoints.
* **Sub manager tier:** Introduce a hierarchical sub manager layer if new life domains are added beyond health and productivity.

---

## 🤝 Contributing

Contributions, bug reports, and feature ideas are welcome. Fork the repository, create a feature branch, and ensure existing tests (`pytest`) and offline pipeline checks pass before opening a pull request.

---

## 📄 License

This project is licensed under the **MIT License**. See [`LICENSE`](./LICENSE) for full terms.

### Model and Key Dependency Credits

* **Laya:** Apache 2.0 License
* **OpenAI GPT OSS 20B (`openai/gpt-oss-20b`):** Apache 2.0 License
* **SentenceTransformers MiniLM (`sentence-transformers/all-MiniLM-L12-v2`):** Apache 2.0 License
* **Cross Encoder Reranker (`cross-encoder/ms-marco-MiniLM-L-6-v2`):** Apache 2.0 License

---

## 👤 Author

**Deepanshu Tevathiya**

* LinkedIn: [deepanshu-tevathiya](https://www.linkedin.com/in/deepanshu-tevathiya/)
* GitHub: [@DeepanshuTevathiya](https://github.com/DeepanshuTevathiya)
