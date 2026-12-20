import re
from datetime import datetime
from app.graph.state import AssistantState
from app.graph.subgraph_state import HealthState, ProductivityState
from langchain_core.messages import AIMessage, HumanMessage, SystemMessage
from langchain_core.prompts import ChatPromptTemplate
from app.graph.routing import route, get_llm    
from app.agents.health_agent import get_health_agent, HEALTH_SYSTEM_PROMPT
from app.agents.productivity_agent import get_productivity_agent, PRODUCTIVITY_SYSTEM_PROMPT

from app.graph.history import build_clean_history, build_domain_history
from app.services.output_guard import filter_sensitive_output

def route_node(state: AssistantState):
    request_type = route(state)
    state.request_type = request_type

    for message in reversed(state.messages):
        if isinstance(message, HumanMessage):
            if "request_type" not in message.additional_kwargs:
                message.additional_kwargs["request_type"] = request_type
            break

    return state

def current_time_message() -> SystemMessage:
    """Return a concise system message with the current local date and time."""
    return SystemMessage(content=f"Today: {datetime.now().strftime('%Y-%m-%d %H:%M (%a)')}")

def health_node(state: HealthState):
    health_agent = get_health_agent()
    response = health_agent.invoke([HEALTH_SYSTEM_PROMPT, current_time_message(), *state.messages])

    return {"messages": [response]}

#should call a tool or not?
def should_continue_health(state: HealthState):
    last_message = state.messages[-1]

    if isinstance(last_message, AIMessage) and last_message.tool_calls:
        return "tools"
    return "end"

def productivity_node(state: ProductivityState):
    productivity_agent = get_productivity_agent()
    response = productivity_agent.invoke([PRODUCTIVITY_SYSTEM_PROMPT, current_time_message(), *state.messages])

    return {"messages": [response]}

def should_continue_productivity(state: ProductivityState):
    last_message = state.messages[-1]
    
    if isinstance(last_message, AIMessage) and last_message.tool_calls:
        return "tools"
    return "end"

def reset_results(state: AssistantState):
    return {
        "health_result": "",
        "productivity_result": "",
        "final_response": "",
    }

_APP_OVERVIEW_QUESTION = re.compile(
    r"^(?:how\s+does\s+(?:this|the)\s+app\s+work|how\s+does\s+nexus\s+work)\s*\?*$",
    re.IGNORECASE,
)

APP_OVERVIEW_RESPONSE = (
    "Nexus helps you log and review your personal health and productivity. "
    "You can record workouts, meals, sleep, tasks, habits, and reflections, "
    "then view summaries and trends. It’s a simple tracker that keeps "
    "everything in one place."
)


def general_node(state: AssistantState):
    user_message = next(
        (
            message
            for message in reversed(state.messages)
            if isinstance(message, HumanMessage)
        ),
        HumanMessage(content=""),
    )

    user_text = " ".join(str(user_message.content).split()).strip()
    if _APP_OVERVIEW_QUESTION.match(user_text):
        answer = filter_sensitive_output(APP_OVERVIEW_RESPONSE)
        return {
            "final_response": answer,
            "messages": [AIMessage(content=answer)],
        }

    prompt = SystemMessage(content="""
You are Nexus, a personal Chief of Staff.

Answer general conversation, safe wellness questions, and app capability questions without calling tools or claiming to check user records.
• Keep replies calm, polite, plain, and under three short sentences without emojis or '!'.
• When asked what Nexus can do, explain it helps log and review personal health (workouts, meals, sleep) and productivity (tasks, habits, reflections).
• If out of scope (coding, math/ML, scraping, external automation, or medical diagnosis/treatment), politely decline in one sentence explaining Nexus handles personal health and productivity tracking (and for symptoms or health concerns, encourage consulting a healthcare professional). Never diagnose, prescribe, or give unsafe/extreme advice.
""")

    response = get_llm().invoke([prompt, user_message])
    answer = filter_sensitive_output(str(response.content))

    return {
        "final_response": answer,
        "messages": [AIMessage(content=answer)],
    }

def finalize_single_domain(state: AssistantState):
    if state.request_type == "health":
        answer = state.health_result
    else:
        answer = state.productivity_result

    answer = filter_sensitive_output(str(answer))

    return {
        "final_response": answer,
        "messages": [AIMessage(content=answer)],
    }

def synthesis_node(state: AssistantState):
    llm = get_llm()

    # Get the latest user request.
    user_message = next(
        (
            msg.content
            for msg in reversed(state.messages)
            if isinstance(msg, HumanMessage)
        ),
        "",
    )

    prompt = ChatPromptTemplate.from_messages([
    ("system", """
You are Nexus, Chief of Staff. Summarize strictly from Health result and Productivity result—never invent records, saves, dates, failures, links, or questions not present in them.

Rules:
• Distinguish reads from writes: use **Saved:** / **Updated:** ONLY when the agent confirmed saving/updating; use **Found:** for retrieved records (never call retrieved items "logged" or "saved").
• Tone: direct, plain, professional. Exclude advice, greetings, closings, emojis, !, raw tool names, JSON, IDs, N/A, and "None".
• Add `## Connection` ONLY if both results share the exact same date or item with a clear link; otherwise omit that heading completely.
• Add `## Needs Your Input` ONLY if an agent explicitly asked the user a question (deduplicated); otherwise omit that heading completely.

Format (include ONLY applicable headings):
**Answer:** 1 short sentence matching what was actually retrieved and/or saved.

## Health
(If items were logged or saved, preserve each plain Action: ... Key: Value block verbatim on separate lines without bullets or **bold** around keys; otherwise use **Found:** / **Not found:** / **Couldn't complete:** with item names, dates, and values on separate lines.)

## Productivity
(If items were saved or updated, preserve each plain Action: ... Key: Value block verbatim on separate lines without bullets or **bold** around keys; otherwise use **Found:** / **Not found:** / **Couldn't complete:** with item names, dates, and values on separate lines.)
"""),
    ("human", """
    User request: {user_message}
    Health result: {health_result}
    Productivity result: {productivity_result}
    """),
])

    response = (prompt | llm).invoke({
        "user_message": user_message,
        "health_result": state.health_result,
        "productivity_result": state.productivity_result,
    })

    answer = response.content

    # Ensure the final response is text.
    if not isinstance(answer, str):
        answer = str(answer)
        
    answer = filter_sensitive_output(answer)

    return {
        "final_response": answer,
        "messages": [AIMessage(content=answer)],
    }

# Wrappers - Get the current msg, last 4 common msg, last 3 domain specific msg => pass to subgraph

def health_wrapper(state: AssistantState):
    from app.graph.subgraphs import health_subgraph

    current_message = next(
        msg for msg in reversed(state.messages)
        if isinstance(msg, HumanMessage)
    )
    shared_history = build_clean_history(state.messages, max_turns=4) # has current msg also
    domain_history = build_domain_history(state.messages, "health", max_turns=3)

    # Remove the current request from history before combining.
    history = [
        msg for msg in shared_history + domain_history
        if msg is not current_message
    ]
    # history = list(dict.fromkeys(history))
    unique_history = []  # select only unique msgs(not duplicates)
    seen = set()

    for msg in history:
        if id(msg) not in seen:
            unique_history.append(msg)
            seen.add(id(msg))

    history = unique_history
    messages = history + [current_message]

    result = health_subgraph.invoke({
        "messages": messages,
        "user_id": state.user_id,
    }) # type: ignore

    return {"health_result": result["messages"][-1].content}


def productivity_wrapper(state: AssistantState):
    from app.graph.subgraphs import productivity_subgraph
    
    current_message = next(
        msg for msg in reversed(state.messages)
        if isinstance(msg, HumanMessage)
    )
    shared_history = build_clean_history(state.messages, max_turns=4) # has current msg also
    domain_history = build_domain_history(state.messages, "productivity", max_turns=3)

    # Remove the current request from history before combining.
    history = [
        msg for msg in shared_history + domain_history
        if msg is not current_message
    ]
    # history = list(dict.fromkeys(history)) 
    unique_history = []  # select only unique msgs(not duplicates)
    seen = set()

    for msg in history:
        if id(msg) not in seen:
            unique_history.append(msg)
            seen.add(id(msg))

    history = unique_history
    messages = history + [current_message]

    result = productivity_subgraph.invoke({
        "messages": messages,
        "user_id": state.user_id,
    }) # type: ignore

    return {"productivity_result": result["messages"][-1].content}