"""Shared, low-overhead OpenAI judge adapter for DeepEval metrics."""
from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]
# Load the same local environment file used by the application when present.
load_dotenv(ROOT / ".env")
load_dotenv(ROOT / "backend" / ".env")


@lru_cache(maxsize=1)
def get_llm_judge():
    """Return one cached DeepEval model adapter using the OpenAI Responses API."""
    from deepeval.models import DeepEvalBaseLLM
    from openai import AsyncOpenAI, OpenAI
    from pydantic import BaseModel

    api_key = os.getenv("OPENAI_API_KEY")
    if not api_key:
        raise RuntimeError("Set OPENAI_API_KEY in the environment or project .env file.")

    model_name = os.getenv("OPENAI_EVAL_MODEL", "gpt-6-luna")
    max_output_tokens = int(os.getenv("OPENAI_EVAL_MAX_OUTPUT_TOKENS", "1200"))
    # Reuse API clients across all examples and metrics in this Python run.
    sync_client = OpenAI(api_key=api_key)
    async_client = AsyncOpenAI(api_key=api_key)

    class OpenAIResponsesJudge(DeepEvalBaseLLM):
        """Bridge DeepEval's sync/async interface to OpenAI's structured output API."""

        def load_model(self):
            # DeepEval stores this return value as its synchronous model handle.
            return sync_client

        def generate(self, prompt: str, schema: type[BaseModel] | None = None):
            client = self.model
            if schema is not None:
                result = client.responses.parse(
                    model=model_name,
                    input=prompt,
                    text_format=schema,
                    reasoning={"effort": "low"},
                    max_output_tokens=max_output_tokens,
                )
                if result.output_parsed is None:
                    raise ValueError("OpenAI judge returned no structured result.")
                return result.output_parsed

            result = client.responses.create(
                model=model_name,
                input=prompt,
                reasoning={"effort": "low"},
                max_output_tokens=max_output_tokens,
            )
            return result.output_text

        async def a_generate(self, prompt: str, schema: type[BaseModel] | None = None):
            client = async_client
            if schema is not None:
                result = await client.responses.parse(
                    model=model_name,
                    input=prompt,
                    text_format=schema,
                    reasoning={"effort": "low"},
                    max_output_tokens=max_output_tokens,
                )
                if result.output_parsed is None:
                    raise ValueError("OpenAI judge returned no structured result.")
                return result.output_parsed

            result = await client.responses.create(
                model=model_name,
                input=prompt,
                reasoning={"effort": "low"},
                max_output_tokens=max_output_tokens,
            )
            return result.output_text

        def get_model_name(self) -> str:
            return f"OpenAI/{model_name} (DeepEval judge)"

    return OpenAIResponsesJudge()
