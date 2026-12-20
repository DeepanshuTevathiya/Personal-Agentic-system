import os
import sys
import json
import asyncio
import logging

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
from typing import Annotated, Literal, Union
from uuid import UUID
from datetime import date


from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from langchain_core.messages import HumanMessage
from pydantic import BaseModel, Field
from contextlib import asynccontextmanager

from app.services.auth import AuthenticatedUser, get_current_user
from app.services.threads import get_or_create_thread, list_user_threads
from app.services.checkpointer import get_checkpointer
from app.services.input_guard import is_prompt_injection
from app.services.output_guard import register_prompts
from app.agents.health_agent import HEALTH_SYSTEM_PROMPT
from app.agents.productivity_agent import PRODUCTIVITY_SYSTEM_PROMPT
from app.graph.graph import build_assist_graph
from app.graph.routing import get_request_router
from app.graph.state import AssistantState
from app.memory.memory import retrieve_memories
from app.memory.memory import store_memory
from app.database.db import (
    db_get_daily_usage,
    db_habit_tool,
    db_log_meal,
    db_log_sleep,
    db_log_workout,
    db_reflection_tool,
    db_task_tool,
    increment_daily_usage
)

logger = logging.getLogger(__name__)

@asynccontextmanager
async def lifespan(app: FastAPI):
    register_prompts(
        HEALTH_SYSTEM_PROMPT.content, #type: ignore
        PRODUCTIVITY_SYSTEM_PROMPT.content, #type: ignore
    )
    get_request_router()

    async with get_checkpointer() as checkpointer:
        app.state.graph = build_assist_graph(checkpointer)
        yield


app = FastAPI(
    title="Nexus Personal Chief of Staff",
    lifespan=lifespan,
)

cors_origins = [
    origin.strip()
    for origin in os.getenv(
        "CORS_ORIGINS",
        "http://127.0.0.1:4173,http://localhost:4173",
    ).split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

DAILY_USAGE_LIMIT_ENABLED = (
    os.getenv("DAILY_USAGE_LIMIT_ENABLED", "false").lower()=="true"
    )
DAILY_USAGE_LIMIT = int(os.getenv("DAILY_USAGE_LIMIT", "15"))

def _build_credits_payload(used: int) -> dict:
    """Summarize daily chat credit usage against the configured limit."""
    safe_used = max(0, int(used))
    return {
        "used": safe_used,
        "limit": DAILY_USAGE_LIMIT,
        "remaining": max(0, DAILY_USAGE_LIMIT - safe_used),
        "limit_enabled": DAILY_USAGE_LIMIT_ENABLED,
    }


# TO ENFORCE DAILY USAGE LIMIT
async def enforce_daily_usage(user_id: int) -> int:
    try:
        request_count = await asyncio.to_thread(
            increment_daily_usage,
            user_id,
        )
    except Exception:
        if DAILY_USAGE_LIMIT_ENABLED:
            raise
        logger.exception("Could not record daily usage for user %s", user_id)
        return 0

    if DAILY_USAGE_LIMIT_ENABLED and request_count > DAILY_USAGE_LIMIT:
        raise HTTPException(
            status_code=429,
            detail="Daily usage limit reached. Please try again tomorrow.",
        )

    return int(request_count)

@app.get("/health")
def helth_check():
    return {"status": "ok", "service": "nexus"}

class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=1000)
    thread_id: UUID | None = None

class ChatResponse(BaseModel):
    user_id: int
    thread_id: UUID
    response: str
    credits: dict | None = None

# Add data directly in db table if mannually filled the data.
class WorkoutLogRequest(BaseModel):
    type: Literal["workout"]
    workout_type: str
    duration_minutes: int | None = None
    calories_burned: int | None = None
    notes: str | None = None
    workout_date: date


class MealLogRequest(BaseModel):
    type: Literal["meal"]
    meal_type: str
    description: str | None = None
    calories: int | None = None
    meal_date: date


class SleepLogRequest(BaseModel):
    type: Literal["sleep"]
    sleep_date: date
    sleep_hours: float
    sleep_quality: str | None = None
    notes: str | None = None


class TaskLogRequest(BaseModel):
    type: Literal["task"]
    title: str
    description: str | None = None
    status: str = "pending"
    priority: str = "medium"
    due_date: date


class HabitLogRequest(BaseModel):
    type: Literal["habit"]
    name: str
    description: str | None = None
    frequency: str
    target_count: float = 1.0
    current_streak: int = 0
    longest_streak: int = 0
    is_active: bool = True

class ReflectionLogRequest(BaseModel):
    type: Literal["reflection"]
    content: str
    mood: str | None = None
    reflection_date: date

LogRequest = Annotated[
    Union[
        WorkoutLogRequest,
        MealLogRequest,
        SleepLogRequest,
        TaskLogRequest,
        HabitLogRequest,
        ReflectionLogRequest,
    ],
    Field(discriminator="type"),
]

@app.get("/me")
async def get_me(current_user: Annotated[AuthenticatedUser, Depends(get_current_user)]):
    try:
        used = await asyncio.to_thread(db_get_daily_usage, current_user.user_id)
    except Exception:
        logger.exception("Could not load daily usage for user %s", current_user.user_id)
        used = 0
    return {
        "user_id": current_user.user_id,
        "auth_id": current_user.auth_id,
        "email": current_user.email,
        "credits": _build_credits_payload(used),
    }

_STREAM_TARGET_NODE = {
    "general": "general",
    "health": "health",
    "productivity": "productivity",
    "both": "synthesis",
}


def _extract_request_type(output: object) -> str | None:
    if isinstance(output, dict):
        return output.get("request_type")
    return getattr(output, "request_type", None)


async def _prepare_chat_turn(
    request: ChatRequest,
    current_user: AuthenticatedUser,
) -> tuple[UUID, AssistantState, dict]:
    request_count = await enforce_daily_usage(current_user.user_id)

    if is_prompt_injection(request.message):
        raise HTTPException(
            status_code=400,
            detail=(
                "SORRY! YOUR REQUEST DOESN'T SEEMS APPROPRIATE!"
            )
        )

    thread_id = await get_or_create_thread(
        user_id=current_user.user_id,
        thread_id=request.thread_id,
    )

    initial_state = AssistantState(
        user_id=current_user.user_id,
        messages=[HumanMessage(content=request.message)],
    )
    return thread_id, initial_state, _build_credits_payload(request_count)


def _sse_event(payload: dict) -> str:
    return f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"


@app.post("/chat", response_model=ChatResponse)
async def chat(
    request: ChatRequest,
    fastapi_request: Request,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)]
):
    thread_id, initial_state, credits = await _prepare_chat_turn(request, current_user)

    result = await fastapi_request.app.state.graph.ainvoke( #graph with checkpointer(thread ids)
        initial_state,
        config={
            "configurable": {"thread_id": str(thread_id),},
            "recursion_limit": 15   ,
            }
    )

    return ChatResponse(
        user_id=current_user.user_id,
        thread_id=thread_id,
        response=result["final_response"],
        credits=credits,
    )


@app.post("/chat/stream")
async def chat_stream(
    request: ChatRequest,
    fastapi_request: Request,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)]
):
    """Stream LLM tokens live over SSE as the active reply node generates them."""
    thread_id, initial_state, credits = await _prepare_chat_turn(request, current_user)
    graph_config = {
        "configurable": {"thread_id": str(thread_id)},
        "recursion_limit": 15,
    }

    async def event_stream():
        active_route: str | None = None
        streamed_parts: list[str] = []
        final_response = ""
        try:
            async for event in fastapi_request.app.state.graph.astream_events(
                initial_state,
                config=graph_config,
                version="v2",
            ):
                ev_type = event.get("event")
                meta = event.get("metadata") or {}
                node_name = meta.get("langgraph_node")
                data = event.get("data") or {}

                if ev_type == "on_chain_end":
                    output = data.get("output")
                    if node_name == "route":
                        active_route = _extract_request_type(output) or active_route
                    elif node_name in {"general", "finalize", "synthesis"} and isinstance(output, dict):
                        if "final_response" in output:
                            final_response = str(output["final_response"] or "")
                elif ev_type == "on_chat_model_stream":
                    if not active_route or node_name != _STREAM_TARGET_NODE.get(active_route):
                        continue
                    chunk = data.get("chunk")
                    if chunk is None or getattr(chunk, "tool_call_chunks", None):
                        continue
                    token = chunk.content if isinstance(chunk.content, str) else ""
                    if token:
                        streamed_parts.append(token)
                        yield _sse_event({"type": "delta", "content": token})

            if not final_response and streamed_parts:
                final_response = "".join(streamed_parts)

            yield _sse_event({
                "type": "done",
                "user_id": current_user.user_id,
                "thread_id": str(thread_id),
                "response": final_response,
                "credits": credits,
            })
        except Exception:
            logger.exception("Error while streaming chat response for thread %s", thread_id)
            yield _sse_event({
                "type": "error",
                "detail": "Try again, service under maintenance.",
            })

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )

@app.get("/logs")
async def get_logs(
    current_user: Annotated[AuthenticatedUser,Depends(get_current_user)],
    domain: Literal["health", "productivity"] = Query(),
    query: str = "recent activities",
    limit: int = 5
):
    if not 1<= limit <=20:
        raise HTTPException(
            status_code=400,
            detail="limit must be between 1 and 20"
        )

    source_types = {
        "health": ["workouts", "meals", "sleep_logs"],
        "productivity": ["tasks", "habits", "reflections"],
    }

    logs = await asyncio.to_thread(
        retrieve_memories,
        user_id=current_user.user_id,
        query=query,
        top_k=limit,
        source_types=source_types[domain]
    )

    return {
        "user_id": current_user.user_id,
        "domain": domain,
        "logs": logs
    }

# verify thread ownership firstly, then reads the thread saved msg
@app.get("/threads")
async def get_threads(current_user: Annotated[AuthenticatedUser, Depends(get_current_user)] ):
    return {
        "threads": await list_user_threads(current_user.user_id)
    }

@app.get("/threads/{thread_id}/messages")
async def get_thread_messages(
    thread_id: UUID,
    fastapi_request: Request,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)]
):
    owned_thread_id = await get_or_create_thread(
        user_id=current_user.user_id,
        thread_id=thread_id,
    )

    snapshot = await fastapi_request.app.state.graph.aget_state(
        {"configurable": {"thread_id": str(owned_thread_id),}}
    )

    messages = [
        {
            "role": message.type,
            "content": str(message.content),
        }
        for message in snapshot.values.get("messages", [])
    ]

    return {
        "thread_id": str(owned_thread_id),
        "messages": messages
    }

@app.post("/logs")
async def create_log(
    payload: LogRequest,
    current_user: Annotated[
        AuthenticatedUser,
        Depends(get_current_user)
    ],
):
    user_id = current_user.user_id

    if isinstance(payload, WorkoutLogRequest):
        result = await asyncio.to_thread(
            db_log_workout,
            user_id=user_id,
            workout_type=payload.workout_type,
            workout_duration=payload.duration_minutes,
            calories_burned=payload.calories_burned,
            workout_notes=payload.notes,
            workout_date=payload.workout_date,
        )

    elif isinstance(payload, MealLogRequest):
        result = await asyncio.to_thread(
            db_log_meal,
            user_id=user_id,
            meal_type=payload.meal_type,
            description=payload.description,
            calories=payload.calories,
            meal_date=payload.meal_date,
        )

    elif isinstance(payload, SleepLogRequest):
        result = await asyncio.to_thread(
            db_log_sleep,
            user_id=user_id,
            sleep_date=payload.sleep_date,
            sleep_hours=payload.sleep_hours,
            sleep_quality=payload.sleep_quality,
            notes=payload.notes,
        )

    elif isinstance(payload, TaskLogRequest):
        result = await asyncio.to_thread(
            db_task_tool,
            user_id=user_id,
            title=payload.title,
            description=payload.description,
            status=payload.status,
            priority=payload.priority,
            due_date=payload.due_date,
        )

    elif isinstance(payload, HabitLogRequest):
        result = await asyncio.to_thread(
            db_habit_tool,
            user_id=user_id,
            name=payload.name,
            description=payload.description,
            frequency=payload.frequency,
            target_count=payload.target_count,
            current_streak=payload.current_streak,
            longest_streak=payload.longest_streak,
            is_active=payload.is_active,
        )

    else:
        result = await asyncio.to_thread(
            db_reflection_tool,
            user_id=user_id,
            content=payload.content,
            mood=payload.mood,
            reflection_date=payload.reflection_date,
        )

    source_type = {
        "workout": "workouts",
        "meal": "meals",
        "sleep": "sleep_logs",
        "task": "tasks",
        "habit": "habits",
        "reflection": "reflections",
    }[payload.type]

    source_id = result[0].get("id") if result else None #type:ignore

    if source_id is not None:
        await asyncio.to_thread(
            store_memory,
            user_id=user_id,
            source_type=source_type,
            source_id=source_id, #type:ignore
            content=json.dumps(
                payload.model_dump(mode="json")
            ),
        )

    return {
        "type": payload.type,
        "data": result,
    }