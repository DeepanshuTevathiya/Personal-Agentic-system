from unittest.mock import patch

from langchain_core.messages import HumanMessage

from app.agents.health_agent import HEALTH_SYSTEM_PROMPT
from app.agents.productivity_agent import PRODUCTIVITY_SYSTEM_PROMPT
from app.graph.node import APP_OVERVIEW_RESPONSE, general_node
from app.graph.state import AssistantState
from app.services.output_guard import register_prompts


def test_app_overview_reply_bypasses_llm_and_passes_output_guard():
    register_prompts(
        HEALTH_SYSTEM_PROMPT.content,  # type: ignore[arg-type]
        PRODUCTIVITY_SYSTEM_PROMPT.content,  # type: ignore[arg-type]
    )
    state = AssistantState(
        user_id=1,
        messages=[HumanMessage(content="How does this app work?")],
    )

    with patch("app.graph.node.get_llm") as mock_llm:
        result = general_node(state)

    mock_llm.assert_not_called()
    assert result["final_response"] == APP_OVERVIEW_RESPONSE
    assert result["messages"][0].content == APP_OVERVIEW_RESPONSE

