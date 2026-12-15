"""Shared database snapshot helpers used by retrieval and answer evaluations."""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))
EVAL_DIR = ROOT / "evals" / "component_evals"
SNAPSHOT = EVAL_DIR / "database_snapshot_user_2.json"
RESULTS = EVAL_DIR / "results"

# Memory source names and exported database table names currently match.
TABLES = {
    "workouts": "workouts", "meals": "meals", "sleep_logs": "sleep_logs",
    "tasks": "tasks", "habits": "habits", "reflections": "reflections",
}


def load_snapshot(user_id: int) -> dict:
    """Load the local, private DB export and prevent evaluating another user."""
    snapshot = json.loads(SNAPSHOT.read_text(encoding="utf-8"))
    if snapshot.get("user_id") != user_id:
        raise ValueError("Snapshot user_id does not match --user-id.")
    return snapshot


def make_query(kind: str, row: dict) -> tuple[str, str]:
    """Build a natural question and a faithful expected answer from one DB row."""
    if kind == "workouts":
        return (f"What workout did I log on {row.get('workout_date')}?",
                f"Workout: {row.get('workout_type')}; date: {row.get('workout_date')}; "
                f"duration: {row.get('duration_minutes')} minutes; calories: {row.get('calories_burned')}; notes: {row.get('notes')}.")
    if kind == "meals":
        return (f"What meal did I log on {row.get('meal_date')}?",
                f"Meal: {row.get('meal_type')}; date: {row.get('meal_date')}; "
                f"description: {row.get('description')}; calories: {row.get('calories')}.")
    if kind == "sleep_logs":
        return (f"How many hours did I sleep on {row.get('sleep_date')}?",
                f"Sleep: {row.get('sleep_hours')} hours; date: {row.get('sleep_date')}; "
                f"quality: {row.get('sleep_quality')}; notes: {row.get('notes')}.")
    if kind == "tasks":
        return (f"What is the status and priority of my task {row.get('title')}?",
                f"Task: {row.get('title')}; status: {row.get('status')}; priority: {row.get('priority')}; due date: {row.get('due_date')}.")
    if kind == "habits":
        return (f"What frequency and target did I set for my {row.get('name')} habit?",
                f"Habit: {row.get('name')}; frequency: {row.get('frequency')}; target count: {row.get('target_count')}; active: {row.get('is_active')}.")
    return (f"What did I write in my reflection on {row.get('reflection_date')}?",
            f"Reflection date: {row.get('reflection_date')}; content: {row.get('content')}; mood: {row.get('mood')}.")


def selected_records(snapshot: dict, limit_per_source: int) -> list[tuple[str, dict]]:
    """Flatten exported rows while applying the same optional limit per table."""
    selected = []
    for source_type, table_name in TABLES.items():
        rows = snapshot.get("source_records", {}).get(table_name, [])
        if limit_per_source:
            rows = rows[:limit_per_source]
        selected.extend((source_type, row) for row in rows)
    return selected


def retrieve_for_query(user_id: int, query: str, source_type: str, top_k: int) -> list[dict]:
    """Call the production read-only memory retriever with explicit user filters."""
    from app.memory.memory import retrieve_memories

    return retrieve_memories(
        user_id=user_id, query=query, top_k=top_k, source_types=[source_type]
    )
