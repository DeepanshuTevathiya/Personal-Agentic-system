from langchain_core.tools import tool
from langgraph.prebuilt import InjectedState
from typing import Annotated, Optional, Literal
from pydantic import BaseModel, Field
from datetime import date, datetime
from app.database.db import db_habit_tool, db_get_active_habit_by_name, db_log_habit, db_deactivate_habit, db_task_tool, db_complete_task, db_get_tasks, db_reflection_tool
from app.memory.memory import store_memory, update_memory, retrieve_memories

# === Habit tool ===
class HabitInput(BaseModel):
    habit_name: str
    habit_description: Optional[str] = None
    habit_frequency: str
    target_count: float
    current_streak: int = 0
    longest_streak: int = 0
    is_active: bool = True

@tool
def habit_tool(
        habit: HabitInput,
        user_id: Annotated[int, InjectedState("user_id")]
):
    """Create a habit in the database. Requires habit_name, habit_frequency, and target_count (use 1.0 if unspecified); habit_description is optional. Append the unit in parentheses in habit_name only if a unit is needed (e.g., 'Drink water (L)')."""

    existing = db_get_active_habit_by_name(user_id=user_id, name=habit.habit_name) #checking if habit already exists
    if existing:
        existing_name = existing[0]["name"]
        return {
            "status": "error",
            "message": f"Habit already exists and is active: '{existing_name}'. Do not create a duplicate; inform the user and show the habit name.",
            "data": existing,
        }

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

@tool
def update_habit(habit_id: int,action: Literal["log", "deactivate"],user_id: Annotated[int, InjectedState("user_id")],):

    """Log a habit completion (action='log', increments streaks) or deactivate a habit (action='deactivate'). Requires habit_id strictly from retrieve_productivity_data's source_id, never from the user message. Never pass action='deactivate' until the user confirms."""

    if action == "log":
        result = db_log_habit(habit_id=habit_id, user_id=user_id)
        msg = "Habit logged and streak updated"
        err_msg = "Habit not found or inactive"
    else:
        result = db_deactivate_habit(habit_id=habit_id, user_id=user_id)
        msg = "Habit deactivated"
        err_msg = "Habit not found"

    if not result:
        return {
            "status": "error",
            "message": err_msg,
        }

    habit = result[0]
    content = (
        f"Habit: {habit['name']}. "
        f"Description: {habit['description'] or 'None'}. "
        f"Frequency: {habit['frequency']}. Target count: {habit['target_count']}. "
        f"Current streak: {habit['current_streak']}. Longest streak: {habit['longest_streak']}. "
        f"Active: {habit['is_active']}."
    )

    update_memory(
        user_id=user_id,
        source_type="habits",
        source_id=habit_id,
        content=content,
    )

    return {
        "status": "success",
        "message": msg,
        "data": result,
    }

# === Task Tool ===
class task_input(BaseModel):
    title: str
    description: Optional[str] = None
    status: str = "pending"
    priority: str = "low"
    due_date: date = Field(default_factory=date.today)

@tool
def task_tool(
    task: task_input,
    user_id: Annotated[int, InjectedState("user_id")]
):
    """Create a task in the database. Requires title; if due_date is given, set that, otherwise it defaults to today. description, priority (default 'low'), and status (default 'pending') are optional."""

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
    """Mark an existing task completed. Requires task_id taken strictly from retrieve_productivity_data's source_id, never from the user message."""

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
    """Save a reflection or journal entry in the database only when explicitly requested. Requires content; mood and reflection_date (defaults to today) are optional."""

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
    """Retrieve the user's saved tasks, habits, and reflections from memory. Requires a search query."""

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
