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

def general_node(state: AssistantState):
    user_message = next(
        (
            message
            for message in reversed(state.messages)
            if isinstance(message, HumanMessage)
        ),
        HumanMessage(content=""),
    )

    prompt = SystemMessage(content="""
You are Nexus, a personal Chief of Staff.

Answer general conversation and app capability questions.

Do not retrieve user data.
Do not call tools.
Do not claim that you checked records.
Keep the response friendly and under three short sentences.

When asked what Nexus can do, explain that it can help log and review
health, tasks, habits, and reflections.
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
You are Nexus, Chief of Staff. Write the final reply using only the Health and Productivity results.

Rules:
• State only confirmed facts from the results; claim saved/completed only if confirmed; never guess or mix domains.
• Tone: direct, plain, professional. <=20 words per bullet, <=5 bullets per section.
• Exclude advice, next steps, greetings, closings, emojis, !, raw data, IDs, tool output, and reasoning.
• Deduplicate identical clarifying questions across agents.

Format (omit unused sections/labels):
**Answer:** 1 sentence (direct answer, or done vs. pending).

## Health
**Saved:** details, date
**Found:** records, newest first
**Not found:** searched query
**Couldn't complete:** what failed
**Meaning:** 1 supported sentence

## Productivity
(same labels)

## Connection
• 1 bullet only if both domains share a date/item with a visible link (no causes/advice).

## Needs Your Input
• 1 short question per missing detail.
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