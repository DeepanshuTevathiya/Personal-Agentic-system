from langchain_core.tools import tool
from langgraph.prebuilt import InjectedState
from typing import Annotated, Optional
from pydantic import BaseModel
from datetime import date, datetime
from app.database.db import db_habit_tool, db_task_tool, db_complete_task, db_get_tasks, db_reflection_tool
from app.memory.memory import store_memory, update_memory, retrieve_memories

# === Habit tool ===
class HabitInput(BaseModel):
    habit_name: str
    habit_description: Optional[str] = None
    habit_frequency: str
    target_count: int
    current_streak: int = 0
    longest_streak: int = 0
    is_active: bool = True

@tool
def habit_tool(
        habit: HabitInput,
        user_id: Annotated[int, InjectedState("user_id")]
):
    """Log habit progress in database."""

    result = db_habit_tool(
        user_id = user_id,
        name = habit.habit_name,
        description = habit.habit_description,
        frequency = habit.habit_frequency,
        target_count = habit.target_count,
        current_streak = habit.current_streak,
        longest_streak = habit.longest_streak,
        is_active = habit.is_active
    )

    # Index the saved habit so the productivity memory search can find it later.
    if not result:
        return {
            "status": "error",
            "message": "Failed to log habit.",
            "data": result
        }

    habit_id = result[0]["id"]
    memory_content = (
        f"Habit: {habit.habit_name}. "
        f"Description: {habit.habit_description or 'None'}. "
        f"Frequency: {habit.habit_frequency}. Target count: {habit.target_count}. "
        f"Current streak: {habit.current_streak}. Longest streak: {habit.longest_streak}. "
        f"Active: {habit.is_active}."
    )
    store_memory(
        user_id=user_id,
        source_type="habits",
        source_id=habit_id,
        content=memory_content,
    )

    return {
        "status": "Successfull",
        "data": result
    }

# === Task Tool ===
class task_input(BaseModel):
    title: str
    description: Optional[str] = None
    status: str = "pending"
    priority: str = "low"
    due_date: date

@tool
def task_tool(
    task: task_input,
    user_id: Annotated[int, InjectedState("user_id")]
):
    """Log tasks in database."""

    result = db_task_tool(
        user_id=user_id,
        title=task.title,
        description=task.description,
        status=task.status,
        priority=task.priority,
        due_date=task.due_date
    )

    if not result:
        return {
            "status": "error",
            "message": "Failed to log task.",
            "data": result
        }

    task_id = result[0]["id"]

    content = (
        f"Task: {task.title}. "
        f"Description: {task.description or 'None'}. "
        f"Status: {task.status}. "
        f"Priority: {task.priority}. "
        f"Due date: {task.due_date}."
    )

    store_memory(
        user_id=user_id,
        source_type="tasks",
        source_id=task_id,
        content=content
    )

    return {
        "status": "Successfull",
        "message": "Task logged successfully",
        "data": result
    }

# === Update Task ===
@tool
def complete_task(
    task_id: int,
    user_id: Annotated[int, InjectedState("user_id")]
):
    """Mark an existing task as completed."""

    result = db_complete_task(
        task_id=task_id,
        user_id=user_id
    )

    if not result:
        return {
            "status": "error",
            "message": "Task not found"
        }

    task = result[0]
    content = (
        f"Task: {task['title']}. "
        f"Description: {task['description'] or 'None'}. "
        f"Status: {task['status']}. "
        f"Priority: {task['priority']}. "
        f"Due date: {task['due_date']}."
    )

    update_memory(
        user_id=user_id,
        source_type="tasks",
        source_id=task_id,
        content=content
    )

    return {
        "status": "success",
        "message": "Task completed successfully",
        "data": result
    }

# == Get Tasks ==
@tool
def get_tasks(
    user_id: Annotated[int, InjectedState("user_id")]
):
    """Get all tasks belonging to the current user."""

    result = db_get_tasks(user_id)

    return {
        "status": "success",
        "data": result
    }

# == Reflection Tools == 
class ReflectionInput(BaseModel):
    content: str
    mood: Optional[str] = None
    reflection_date: Optional[date] = None

@tool
def reflection_tool(
    reflection: ReflectionInput,
    user_id: Annotated[int, InjectedState("user_id")]
):
    """Log reflection in database."""

    reflection.reflection_date = reflection.reflection_date or date.today()

    result = db_reflection_tool(
        user_id = user_id,
        content = reflection.content,
        mood = reflection.mood,
        reflection_date = reflection.reflection_date
    )

    # Index the reflection so the productivity memory search can retrieve it.
    if not result:
        return {
            "status": "error",
            "message": "Failed to log reflection.",
            "data": result
        }

    reflection_id = result[0]["id"]
    memory_content = (
        f"Reflection: {reflection.content}. "
        f"Mood: {reflection.mood or 'Not specified'}. "
        f"Date: {reflection.reflection_date}."
    )
    store_memory(
        user_id=user_id,
        source_type="reflections",
        source_id=reflection_id,
        content=memory_content,
    )

    return {
        "status": "success",
        "message": "reflections logged successfully",
        "data": result
    }

# Retrieve data from vector db(memory)

@tool
def retrieve_productivity_data(
    query: str,
    user_id: Annotated[int, InjectedState("user_id")]
):
    """Retrieve relevant productivity data from memory."""

    result = retrieve_memories(
        user_id=user_id,
        query=query,
        top_k=3,
        source_types=["tasks", "habits", "reflections"]
    )
    return {
        "status": "success",
        "data": result
    }
