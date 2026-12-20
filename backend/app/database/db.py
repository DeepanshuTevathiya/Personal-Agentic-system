from app.database.config import supabase
from datetime import datetime, timezone
#--------------------------------------- HEALTH -----------------------------------------------
# LOG WORKOUT SESSION
def db_log_workout(
        user_id: int,
        workout_type: str,
        workout_duration: int | None,
        calories_burned: int | None,
        workout_notes: str | None,
        workout_date
):
    data = {
        "user_id": user_id,
        "workout_type": workout_type,
        "duration_minutes": workout_duration,
        "calories_burned": calories_burned,
        "notes": workout_notes,
        "workout_date": workout_date.isoformat()
    }

    result = supabase.table("workouts").insert(data).execute()
    return result.data

# LOG MEAL DATA
def db_log_meal(
        user_id: int,
        meal_type: str,
        description: str | None,
        calories: int | None,
        meal_date
):
    data = {
        "user_id": user_id,
        "meal_type": meal_type,
        "description": description,
        "calories": calories,
        "meal_date": meal_date.isoformat()
    }

    result = supabase.table("meals").insert(data).execute()
    return result.data

# LOG SLEEP DATA
def db_log_sleep(
        user_id: int,
        sleep_date,
        sleep_hours: float,
        sleep_quality: str | None,
        notes: str | None
):
    data = {
        "user_id": user_id,
        "sleep_date": sleep_date.isoformat(),
        "sleep_hours": sleep_hours,
        "sleep_quality": sleep_quality,
        "notes": notes
    }

    result = supabase.table("sleep_logs").insert(data).execute()
    return result.data

# STORE EMBEDDING DATA
def db_store_memory(
        user_id: int,
        source_type: str,
        source_id: int,
        content: str,
        embedding: list
):
    data = {
        "user_id": user_id,
        "source_type": source_type,
        "source_id": source_id,
        "content": content,
        "embedding": embedding
    }

    result = supabase.table("memories").insert(data).execute()
    return result.data

# UPDATE CONTENT IN MEMORY TABLE
def db_update_memory(
        user_id: int,
        source_type: str,
        source_id: int,
        content: str,
        embedding: list[float]
):
    data = {
        "content": content,
        "embedding": embedding
    }

    result = supabase.table("memories").update(data).eq("user_id", user_id).eq("source_id", source_id).eq("source_type", source_type).execute()
    return result.data

#--------------------------------------- PRODUCTIVITY --------------------------------------------

def db_habit_tool(
        user_id: int,
        name: str,
        description: str | None,
        frequency: str,
        target_count: float,
        current_streak: int,
        longest_streak: int,
        is_active: bool
):
    data = {
        "user_id":user_id,
        "name":name.strip(),
        "description":description,
        "frequency":frequency,
        "target_count":target_count,
        "current_streak":current_streak,
        "longest_streak":longest_streak,
        "is_active":is_active
    }

    result = supabase.table("habits").insert(data).execute()
    return result.data

def db_get_active_habit_by_name(user_id: int, name: str): #do prevent duplicate habit
    clean_name = name.strip()
    result = (supabase.table("habits").select("*").eq("user_id", user_id).eq("is_active", True).ilike("name", clean_name).execute())
    return result.data

def db_log_habit(habit_id: int, user_id: int):
    existing = (supabase.table("habits").select("*").eq("id", habit_id).eq("user_id", user_id).execute())
    if not existing.data:
        return []

    habit = existing.data[0]
    if not habit.get("is_active", True):
        return []

    new_current = int(habit.get("current_streak") or 0) + 1
    new_longest = max(int(habit.get("longest_streak") or 0), new_current)

    result = (
        supabase.table("habits")
        .update({
            "current_streak": new_current,
            "longest_streak": new_longest,
        })
        .eq("id", habit_id)
        .eq("user_id", user_id)
        .execute()
    )
    return result.data

def db_deactivate_habit(habit_id: int, user_id: int):
    result = (supabase.table("habits").update({"is_active": False}).eq("id", habit_id).eq("user_id", user_id).execute())
    return result.data

# Create task
def db_task_tool(
        user_id: int,
        title: str,
        description: str | None,
        status: str,
        priority: str,
        due_date
):
    data = {
        "user_id": user_id,
        "title": title,
        "description": description,
        "status": status,
        "priority": priority,
        "due_date": due_date.isoformat() if due_date else None
    }

    result = supabase.table("tasks").insert(data).execute()
    return result.data

# Update task
def db_complete_task(task_id: int, user_id: int):
    data = {
        "status": "completed",
        "completed_at": datetime.now().isoformat()
    }

    result = supabase.table("tasks").update(data).eq("id", task_id).eq("user_id", user_id).execute()
    return result.data

# Get Task
def db_get_tasks(user_id: int):
    result = supabase.table("tasks").select("*").eq("user_id", user_id).order("created_at", desc=True).execute()
    return result.data

# Reflection Task
def db_reflection_tool(
        user_id: int,
        content: str,
        mood: str | None,
        reflection_date
):

    data = {
        "user_id": user_id,
        "content": content,
        "mood": mood,
        "reflection_date": reflection_date.isoformat()
    }

    result = supabase.table("reflections").insert(data).execute()
    return result.data

#--------------------------------------- Daily Usage --------------------------------------------
def increment_daily_usage(user_id: int) -> int:
    today = datetime.now(timezone.utc).date().isoformat()
    result = supabase.rpc(
        "increment_daily_usage",
        {"p_user_id": user_id, "p_usage_date": today},
    ).execute()

    if result.data is None: #type:ignore
        raise RuntimeError("Daily usage counter did not return a value")

    return result.data #type:ignore


def db_get_daily_usage(user_id: int) -> int:
    """Return today's chat request count for the user without incrementing it."""
    today = datetime.now(timezone.utc).date().isoformat()
    result = (
        supabase.table("daily_usage")
        .select("request_count")
        .eq("user_id", user_id)
        .eq("usage_date", today)
        .execute()
    )
    if not result.data:
        return 0
    return int(result.data[0].get("request_count") or 0)