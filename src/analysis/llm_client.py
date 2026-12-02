"""Structured LLM client supporting Google Gemini (free tier default) and OpenAI.

Uses OpenAI's SDK with Gemini's OpenAI-compatible endpoint so the same Pydantic
Structured Outputs, two-layer retry logic, and telemetry work seamlessly for both:
  - Google Gemini (default): GEMINI_API_KEY + https://generativelanguage.googleapis.com/v1beta/openai/
  - OpenAI (optional): OPENAI_API_KEY

Retry layers:
1. Transient API / free-tier rate-limit errors (429, timeout, 5xx) -> exponential backoff.
2. Schema validation or quote-grounding failures -> self-correction retry with error feedback.
"""

from __future__ import annotations

import os
import time
from dataclasses import dataclass
from typing import Callable, Generic, Protocol, TypeVar

from dotenv import load_dotenv
from openai import (
    APIConnectionError,
    APITimeoutError,
    InternalServerError,
    OpenAI,
    RateLimitError,
)
from pydantic import BaseModel, ValidationError

from src.analysis.prompts import build_self_correction_prompt

T = TypeVar("T", bound=BaseModel)

GEMINI_OPENAI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai/"
DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"
DEFAULT_OPENAI_MODEL = "gpt-4o-mini"

# Published paid-tier USD prices per 1M tokens (input, output).
# Even when running on Google AI Studio free tier, we compute equivalent paid-tier
# production cost from actual measured prompt/completion tokens (R7 requirement).
MODEL_PRICING_PER_1M: dict[str, tuple[float, float]] = {
    "gemini-3.8-flash": (0.15, 0.60),
    "gemini-3.5-flash-lite": (0.075, 0.30),
    "gemini-2.5-flash": (0.15, 0.60),
    "gemini-2.5-flash-lite": (0.10, 0.40),
    "gemini-2.0-flash": (0.10, 0.40),
    "gemini-2.0-flash-lite": (0.075, 0.30),
    "gpt-4o-mini": (0.15, 0.60),
    "gpt-4o": (2.50, 10.00),
    "gpt-4.1-mini": (0.40, 1.60),
    "gpt-4.1-nano": (0.10, 0.40),
    "gpt-4.1": (2.00, 8.00),
}


def get_model_pricing(model_name: str) -> tuple[float, float]:
    """Return (input_per_1m_usd, output_per_1m_usd) for a model name."""
    if model_name in MODEL_PRICING_PER_1M:
        return MODEL_PRICING_PER_1M[model_name]
    lower = model_name.lower()
    if "gemini" in lower and "lite" in lower:
        return (0.075, 0.30)
    if "gemini" in lower and "flash" in lower:
        return (0.15, 0.60)
    if "gemini" in lower and "pro" in lower:
        return (1.25, 10.00)
    return (0.15, 0.60)


def estimate_cost_usd(
    model_name: str, prompt_tokens: int, completion_tokens: int
) -> float:
    """Estimate USD cost for a single call based on published per-1M token rates."""
    input_rate, output_rate = get_model_pricing(model_name)
    cost = (prompt_tokens / 1_000_000) * input_rate + (
        completion_tokens / 1_000_000
    ) * output_rate
    return round(cost, 6)


@dataclass
class LLMCallResult(Generic[T]):
    """Parsed Pydantic output plus telemetry for a single logical LLM step."""

    parsed: T
    prompt_tokens: int = 0
    completion_tokens: int = 0
    latency_ms: float = 0.0
    retries: int = 0
    model_name: str = ""


class StructuredClientProtocol(Protocol):
    """Protocol implemented by StructuredLLMClient and mock test clients."""

    model_name: str

    def parse_structured(
        self,
        *,
        system_prompt: str,
        user_prompt: str,
        response_model: type[T],
        post_validator: Callable[[T], str | None] | None = None,
    ) -> LLMCallResult[T]: ...


class StructuredLLMClient:
    """Gemini / OpenAI structured-output wrapper with backoff & self-correction."""

    TRANSIENT_ERRORS = (
        RateLimitError,
        APITimeoutError,
        APIConnectionError,
        InternalServerError,
    )

    def __init__(
        self,
        *,
        api_key: str | None = None,
        model_name: str | None = None,
        provider: str | None = None,
        base_url: str | None = None,
        temperature: float = 0.0,
        max_api_retries: int = 4,
        max_validation_retries: int = 2,
        backoff_base_seconds: float = 2.0,
        min_request_interval_seconds: float | None = None,
        timeout_seconds: float = 60.0,
    ) -> None:
        load_dotenv()

        placeholders = {
            "",
            "your_api_key_here",
            "your_gemini_api_key_here",
            "your_openai_api_key_here",
            "your_key",
        }

        def _clean_key(val: str | None) -> str:
            cleaned = (val or "").strip().strip('"').strip("'")
            return "" if cleaned.lower() in placeholders else cleaned

        resolved_provider = (provider or os.getenv("LLM_PROVIDER", "")).strip().lower()
        gemini_key = _clean_key(os.getenv("GEMINI_API_KEY")) or _clean_key(
            os.getenv("GOOGLE_API_KEY")
        )
        openai_key = _clean_key(os.getenv("OPENAI_API_KEY"))

        # Auto-detect provider: prefer Gemini (free tier) unless explicitly set to openai
        if not resolved_provider:
            if gemini_key or not openai_key:
                resolved_provider = "gemini"
            else:
                resolved_provider = "openai"

        self.provider = resolved_provider

        if self.provider == "gemini":
            resolved_key = _clean_key(api_key) or gemini_key
            if not resolved_key:
                raise ValueError(
                    "GEMINI_API_KEY / GOOGLE_API_KEY is not set. Get a free key from "
                    "https://aistudio.google.com/apikey and add it to your .env file."
                )
            resolved_base_url = base_url or os.getenv(
                "LLM_BASE_URL", GEMINI_OPENAI_BASE_URL
            )
            self.model_name = (
                model_name or os.getenv("MODEL_NAME") or DEFAULT_GEMINI_MODEL
            )
            # Optimal pacing for Gemini free tier (~10-12 RPM, avoids 429; configurable via env)
            default_interval = float(os.getenv("GEMINI_MIN_INTERVAL_SECONDS", "4.0"))
        elif self.provider == "openai":
            resolved_key = _clean_key(api_key) or openai_key
            if not resolved_key:
                raise ValueError(
                    "OPENAI_API_KEY is not set. Add it to your .env file or switch "
                    "LLM_PROVIDER=gemini for the free tier."
                )
            resolved_base_url = base_url or os.getenv("LLM_BASE_URL") or None
            self.model_name = (
                model_name or os.getenv("MODEL_NAME") or DEFAULT_OPENAI_MODEL
            )
            default_interval = 0.0
        else:
            raise ValueError(
                f"Unsupported LLM_PROVIDER '{self.provider}'. Use 'gemini' or 'openai'."
            )

        self.base_url = resolved_base_url
        self.temperature = temperature
        self.max_api_retries = max_api_retries
        self.max_validation_retries = max_validation_retries
        self.backoff_base_seconds = backoff_base_seconds
        self.min_request_interval_seconds = (
            default_interval
            if min_request_interval_seconds is None
            else min_request_interval_seconds
        )
        self._last_request_ts: float = 0.0

        client_kwargs: dict[str, object] = {
            "api_key": resolved_key,
            "timeout": timeout_seconds,
        }
        if resolved_base_url:
            client_kwargs["base_url"] = resolved_base_url
        self._client = OpenAI(**client_kwargs)  # type: ignore[arg-type]

    def _pace_request(self) -> None:
        if self.min_request_interval_seconds <= 0:
            return
        now = time.perf_counter()
        elapsed = now - self._last_request_ts
        if self._last_request_ts > 0 and elapsed < self.min_request_interval_seconds:
            time.sleep(self.min_request_interval_seconds - elapsed)
        self._last_request_ts = time.perf_counter()

    def parse_structured(
        self,
        *,
        system_prompt: str,
        user_prompt: str,
        response_model: type[T],
        post_validator: Callable[[T], str | None] | None = None,
    ) -> LLMCallResult[T]:
        """Call Structured Outputs and validate with Pydantic + optional guardrail."""
        messages: list[dict[str, str]] = [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ]

        total_prompt_tokens = 0
        total_completion_tokens = 0
        total_retries = 0
        start_time = time.perf_counter()
        last_error: Exception | None = None

        for val_attempt in range(self.max_validation_retries + 1):
            completion = None
            for api_attempt in range(self.max_api_retries + 1):
                try:
                    self._pace_request()
                    completion = self._client.beta.chat.completions.parse(
                        model=self.model_name,
                        messages=messages,  # type: ignore[arg-type]
                        response_format=response_model,
                        temperature=self.temperature,
                    )
                    break
                except self.TRANSIENT_ERRORS as exc:
                    last_error = exc
                    if api_attempt >= self.max_api_retries:
                        raise
                    total_retries += 1
                    sleep_s = self.backoff_base_seconds * (2**api_attempt)
                    time.sleep(sleep_s)

            assert completion is not None
            if completion.usage:
                total_prompt_tokens += completion.usage.prompt_tokens or 0
                total_completion_tokens += completion.usage.completion_tokens or 0

            message = completion.choices[0].message
            raw_content = message.content or ""

            try:
                parsed: T | None = message.parsed
                if parsed is None:
                    if getattr(message, "refusal", None):
                        raise ValueError(f"Model refused request: {message.refusal}")
                    parsed = response_model.model_validate_json(raw_content)

                # Re-validate to guarantee model_validator rules ran
                parsed = response_model.model_validate(parsed.model_dump())

                if post_validator is not None:
                    domain_error = post_validator(parsed)
                    if domain_error:
                        raise ValueError(domain_error)

                elapsed_ms = (time.perf_counter() - start_time) * 1000.0
                return LLMCallResult(
                    parsed=parsed,
                    prompt_tokens=total_prompt_tokens,
                    completion_tokens=total_completion_tokens,
                    latency_ms=round(elapsed_ms, 2),
                    retries=total_retries,
                    model_name=self.model_name,
                )
            except (ValidationError, ValueError) as exc:
                last_error = exc
                if val_attempt >= self.max_validation_retries:
                    raise RuntimeError(
                        f"Failed to obtain valid {response_model.__name__} after "
                        f"{self.max_validation_retries + 1} attempts: {exc}"
                    ) from exc

                total_retries += 1
                if raw_content:
                    messages.append({"role": "assistant", "content": raw_content})
                messages.append(
                    {
                        "role": "user",
                        "content": build_self_correction_prompt(str(exc)),
                    }
                )

        raise RuntimeError(f"Unexpected retry termination: {last_error}")
