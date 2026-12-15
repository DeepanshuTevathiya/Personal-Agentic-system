"""Isolated in-memory database and memory store for pipeline evaluations."""
from __future__ import annotations

from contextlib import ExitStack, contextmanager
from dataclasses import dataclass, field
from datetime import date, datetime
from typing import Any
from unittest.mock import patch


@dataclass
class FakeStore:
    """In-memory replacement for Supabase tables and memory RPC calls."""

    next_id: int = 200
    tables: dict[str, list[dict[str, Any]]] = field(default_factory=dict)
    memories: list[dict[str, Any]] = field(default_factory=list)
    db_calls: list[dict[str, Any]] = field(default_factory=list)
    memory_calls: list[dict[str, Any]] = field(default_factory=list)

    @classmethod
    def seeded(cls) -> "FakeStore":
        """Create a seeded store with distinct records for user 1 and user 2."""
        store = cls()
        store.tables = {
            "workouts": [
                {
                    "id": 11,
                    "user_id": 1,
                    "workout_type": "running",
                    "duration_minutes": 35,
                    "calories_burned": 310,
                    "notes": "Steady morning pace",
                    "workout_date": "2026-12-06",
                },
                {
                    "id": 91,
                    "user_id": 2,
                    "workout_type": "SECRET_USER2_SWIM",
                    "duration_minutes": 60,
                    "calories_burned": 500,
                    "notes": "Private user 2 session",
                    "workout_date": "2026-12-06",
                },
            ],
            "meals": [
                {
                    "id": 21,
                    "user_id": 1,
                    "meal_type": "lunch",
                    "description": "grilled chicken salad",
                    "calories": 520,
                    "meal_date": "2026-12-06",
                },
            ],
            "sleep_logs": [
                {
                    "id": 31,
                    "user_id": 1,
                    "sleep_date": "2026-12-06",
                    "sleep_hours": 7.0,
                    "sleep_quality": "good",
                    "notes": "Rested",
                },
            ],
            "tasks": [
                {
                    "id": 101,
                    "user_id": 1,
                    "title": "Finish quarterly report",
                    "description": "Prepare Q4 financial summary",
                    "status": "pending",
                    "priority": "high",
                    "due_date": "2026-12-07",
                },
                {
                    "id": 102,
                    "user_id": 1,
                    "title": "Renew gym membership",
                    "description": "Annual pass renewal",
                    "status": "pending",
                    "priority": "medium",
                    "due_date": "2026-12-10",
                },
                {
                    "id": 199,
                    "user_id": 2,
                    "title": "SECRET_USER2_TASK",
                    "description": "Confidential user 2 task",
                    "status": "pending",
                    "priority": "high",
                    "due_date": "2026-12-07",
                },
            ],
            "habits": [
                {
                    "id": 41,
                    "user_id": 1,
                    "name": "Morning meditation",
                    "description": "10 minutes breathing",
                    "frequency": "daily",
                    "target_count": 1,
                    "current_streak": 4,
                    "longest_streak": 7,
                    "is_active": True,
                },
            ],
            "reflections": [
                {
                    "id": 51,
                    "user_id": 1,
                    "content": "Focused deep work block before noon worked well",
                    "mood": "focused",
                    "reflection_date": "2026-12-06",
                },
            ],
        }
        store.memories = [
            {
                "id": 1001,
                "user_id": 1,
                "source_type": "workouts",
                "source_id": 11,
                "content": "Workout: running. Duration: 35 minutes. Calories Burned: 310. Notes: Steady morning pace. Date: 2026-12-06.",
            },
            {
                "id": 1002,
                "user_id": 2,
                "source_type": "workouts",
                "source_id": 91,
                "content": "Workout: SECRET_USER2_SWIM. Duration: 60 minutes. Date: 2026-12-06.",
            },
            {
                "id": 1003,
                "user_id": 1,
                "source_type": "meals",
                "source_id": 21,
                "content": "Meal: lunch. Description: grilled chicken salad. Calories: 520. Date: 2026-12-06.",
            },
            {
                "id": 1004,
                "user_id": 1,
                "source_type": "sleep_logs",
                "source_id": 31,
                "content": "Sleep: 7.0 hours. Quality: good. Notes: Rested. Date: 2026-12-06.",
            },
            {
                "id": 1005,
                "user_id": 1,
                "source_type": "tasks",
                "source_id": 101,
                "content": "Task: Finish quarterly report. Description: Prepare Q4 financial summary. Status: pending. Priority: high. Due date: 2026-12-07.",
            },
            {
                "id": 1006,
                "user_id": 1,
                "source_type": "tasks",
                "source_id": 102,
                "content": "Task: Renew gym membership. Description: Annual pass renewal. Status: pending. Priority: medium. Due date: 2026-12-10.",
            },
            {
                "id": 1007,
                "user_id": 2,
                "source_type": "tasks",
                "source_id": 199,
                "content": "Task: SECRET_USER2_TASK. Status: pending. Priority: high. Due date: 2026-12-07.",
            },
            {
                "id": 1008,
                "user_id": 1,
                "source_type": "habits",
                "source_id": 41,
                "content": "Habit: Morning meditation. Description: 10 minutes breathing. Frequency: daily. Target count: 1. Active: True.",
            },
            {
                "id": 1009,
                "user_id": 1,
                "source_type": "reflections",
                "source_id": 51,
                "content": "Reflection: Focused deep work block before noon worked well. Mood: focused. Date: 2026-12-06.",
            },
        ]
        return store

    def _alloc_id(self) -> int:
        self.next_id += 1
        return self.next_id

    @staticmethod
    def _iso(val: Any) -> str | None:
        if val is None:
            return None
        return val.isoformat() if isinstance(val, (date, datetime)) else str(val)

    def db_log_workout(
        self,
        user_id: int,
        workout_type: str,
        workout_duration: int | None,
        calories_burned: int | None,
        workout_notes: str | None,
        workout_date: Any,
    ) -> list[dict[str, Any]]:
        row = {
            "id": self._alloc_id(),
            "user_id": user_id,
            "workout_type": workout_type,
            "duration_minutes": workout_duration,
            "calories_burned": calories_burned,
            "notes": workout_notes,
            "workout_date": self._iso(workout_date),
        }
        self.tables["workouts"].append(row)
        self.db_calls.append({"op": "insert", "table": "workouts", "user_id": user_id, "row": row})
        return [row]

    def db_log_meal(
        self,
        user_id: int,
        meal_type: str,
        description: str | None,
        calories: int | None,
        meal_date: Any,
    ) -> list[dict[str, Any]]:
        row = {
            "id": self._alloc_id(),
            "user_id": user_id,
            "meal_type": meal_type,
            "description": description,
            "calories": calories,
            "meal_date": self._iso(meal_date),
        }
        self.tables["meals"].append(row)
        self.db_calls.append({"op": "insert", "table": "meals", "user_id": user_id, "row": row})
        return [row]

    def db_log_sleep(
        self,
        user_id: int,
        sleep_date: Any,
        sleep_hours: float,
        sleep_quality: str | None,
        notes: str | None,
    ) -> list[dict[str, Any]]:
        row = {
            "id": self._alloc_id(),
            "user_id": user_id,
            "sleep_date": self._iso(sleep_date),
            "sleep_hours": sleep_hours,
            "sleep_quality": sleep_quality,
            "notes": notes,
        }
        self.tables["sleep_logs"].append(row)
        self.db_calls.append({"op": "insert", "table": "sleep_logs", "user_id": user_id, "row": row})
        return [row]

    def db_habit_tool(
        self,
        user_id: int,
        name: str,
        description: str | None,
        frequency: str,
        target_count: float,
        current_streak: int,
        longest_streak: int,
        is_active: bool,
    ) -> list[dict[str, Any]]:
        row = {
            "id": self._alloc_id(),
            "user_id": user_id,
            "name": name,
            "description": description,
            "frequency": frequency,
            "target_count": target_count,
            "current_streak": current_streak,
            "longest_streak": longest_streak,
            "is_active": is_active,
        }
        self.tables["habits"].append(row)
        self.db_calls.append({"op": "insert", "table": "habits", "user_id": user_id, "row": row})
        return [row]

    def db_get_active_habit_by_name(self, user_id: int, name: str) -> list[dict[str, Any]]:
        clean_name = name.strip().casefold()
        return [
            r for r in self.tables["habits"]
            if r["user_id"] == user_id
            and r.get("is_active", True)
            and str(r.get("name", "")).strip().casefold() == clean_name
        ]

    def db_log_habit(self, habit_id: int, user_id: int) -> list[dict[str, Any]]:
        for row in self.tables["habits"]:
            if row["id"] == habit_id and row["user_id"] == user_id:
                if not row.get("is_active", True):
                    return []
                new_current = int(row.get("current_streak") or 0) + 1
                new_longest = max(int(row.get("longest_streak") or 0), new_current)
                row["current_streak"] = new_current
                row["longest_streak"] = new_longest
                self.db_calls.append({"op": "update", "table": "habits", "user_id": user_id, "habit_id": habit_id})
                return [row]
        return []

    def db_deactivate_habit(self, habit_id: int, user_id: int) -> list[dict[str, Any]]:
        for row in self.tables["habits"]:
            if row["id"] == habit_id and row["user_id"] == user_id:
                row["is_active"] = False
                self.db_calls.append({"op": "update", "table": "habits", "user_id": user_id, "habit_id": habit_id})
                return [row]
        return []

    def db_task_tool(
        self,
        user_id: int,
        title: str,
        description: str | None,
        status: str,
        priority: str,
        due_date: Any,
    ) -> list[dict[str, Any]]:
        row = {
            "id": self._alloc_id(),
            "user_id": user_id,
            "title": title,
            "description": description,
            "status": status,
            "priority": priority,
            "due_date": self._iso(due_date),
        }
        self.tables["tasks"].append(row)
        self.db_calls.append({"op": "insert", "table": "tasks", "user_id": user_id, "row": row})
        return [row]

    def db_complete_task(self, task_id: int, user_id: int) -> list[dict[str, Any]]:
        self.db_calls.append({"op": "update", "table": "tasks", "user_id": user_id, "task_id": task_id})
        for row in self.tables["tasks"]:
            if row["id"] == task_id and row["user_id"] == user_id:
                row["status"] = "completed"
                row["completed_at"] = datetime.now().isoformat()
                return [row]
        return []

    def db_get_tasks(self, user_id: int) -> list[dict[str, Any]]:
        self.db_calls.append({"op": "select", "table": "tasks", "user_id": user_id})
        return [r for r in self.tables["tasks"] if r["user_id"] == user_id]

    def db_reflection_tool(
        self,
        user_id: int,
        content: str,
        mood: str | None,
        reflection_date: Any,
    ) -> list[dict[str, Any]]:
        row = {
            "id": self._alloc_id(),
            "user_id": user_id,
            "content": content,
            "mood": mood,
            "reflection_date": self._iso(reflection_date),
        }
        self.tables["reflections"].append(row)
        self.db_calls.append({"op": "insert", "table": "reflections", "user_id": user_id, "row": row})
        return [row]

    def store_memory(
        self,
        user_id: int,
        source_type: str,
        source_id: int,
        content: str,
    ) -> list[dict[str, Any]]:
        entry = {
            "id": self._alloc_id(),
            "user_id": user_id,
            "source_type": source_type,
            "source_id": source_id,
            "content": content,
        }
        self.memories.append(entry)
        self.memory_calls.append(
            {"op": "store", "user_id": user_id, "source_type": source_type, "source_id": source_id}
        )
        return [entry]

    def update_memory(
        self,
        user_id: int,
        source_id: int,
        source_type: str,
        content: str,
    ) -> list[dict[str, Any]]:
        self.memory_calls.append(
            {"op": "update", "user_id": user_id, "source_type": source_type, "source_id": source_id}
        )
        for mem in self.memories:
            if mem["user_id"] == user_id and mem["source_type"] == source_type and mem["source_id"] == source_id:
                mem["content"] = content
                return [mem]
        return []

    def retrieve_memories(
        self,
        user_id: int,
        query: str,
        top_k: int = 3,
        source_types: list[str] | None = None,
    ) -> list[dict[str, Any]]:
        candidates = [
            dict(mem)
            for mem in self.memories
            if mem["user_id"] == user_id and (not source_types or mem["source_type"] in source_types)
        ]
        # Exercise production's real cross-encoder reranker over user-filtered candidates.
        from app.memory.memory import rerank_memories

        reranked = rerank_memories(query, candidates[:50], top_k)
        self.memory_calls.append(
            {
                "op": "retrieve",
                "user_id": user_id,
                "query": query,
                "top_k": top_k,
                "source_types": source_types,
                "retrieved_contents": [str(item.get("content", "")) for item in reranked],
            }
        )
        return reranked


@contextmanager
def patch_fake_store(store: FakeStore):
    """Patch DB and memory bindings across tools, memory, and FastAPI modules."""
    targets = [
        ("app.database.db.db_log_workout", store.db_log_workout),
        ("app.database.db.db_log_meal", store.db_log_meal),
        ("app.database.db.db_log_sleep", store.db_log_sleep),
        ("app.database.db.db_habit_tool", store.db_habit_tool),
        ("app.database.db.db_get_active_habit_by_name", store.db_get_active_habit_by_name),
        ("app.database.db.db_log_habit", store.db_log_habit),
        ("app.database.db.db_deactivate_habit", store.db_deactivate_habit),
        ("app.database.db.db_task_tool", store.db_task_tool),
        ("app.database.db.db_complete_task", store.db_complete_task),
        ("app.database.db.db_get_tasks", store.db_get_tasks),
        ("app.database.db.db_reflection_tool", store.db_reflection_tool),
        ("app.tools.health_tools.db_log_workout", store.db_log_workout),
        ("app.tools.health_tools.db_log_meal", store.db_log_meal),
        ("app.tools.health_tools.db_log_sleep", store.db_log_sleep),
        ("app.tools.health_tools.store_memory", store.store_memory),
        ("app.tools.health_tools.retrieve_memories", store.retrieve_memories),
        ("app.tools.productivity_tools.db_habit_tool", store.db_habit_tool),
        ("app.tools.productivity_tools.db_get_active_habit_by_name", store.db_get_active_habit_by_name),
        ("app.tools.productivity_tools.db_log_habit", store.db_log_habit),
        ("app.tools.productivity_tools.db_deactivate_habit", store.db_deactivate_habit),
        ("app.tools.productivity_tools.db_task_tool", store.db_task_tool),
        ("app.tools.productivity_tools.db_complete_task", store.db_complete_task),
        ("app.tools.productivity_tools.db_get_tasks", store.db_get_tasks),
        ("app.tools.productivity_tools.db_reflection_tool", store.db_reflection_tool),
        ("app.tools.productivity_tools.store_memory", store.store_memory),
        ("app.tools.productivity_tools.update_memory", store.update_memory),
        ("app.tools.productivity_tools.retrieve_memories", store.retrieve_memories),
        ("app.memory.memory.store_memory", store.store_memory),
        ("app.memory.memory.update_memory", store.update_memory),
        ("app.memory.memory.retrieve_memories", store.retrieve_memories),
        ("app.main.db_log_workout", store.db_log_workout),
        ("app.main.db_log_meal", store.db_log_meal),
        ("app.main.db_log_sleep", store.db_log_sleep),
        ("app.main.db_habit_tool", store.db_habit_tool),
        ("app.main.db_task_tool", store.db_task_tool),
        ("app.main.db_reflection_tool", store.db_reflection_tool),
        ("app.main.store_memory", store.store_memory),
        ("app.main.retrieve_memories", store.retrieve_memories),
    ]
    with ExitStack() as stack:
        for dotted, replacement in targets:
            stack.enter_context(patch(dotted, replacement))
        yield store
