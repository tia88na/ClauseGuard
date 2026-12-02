"""Shared pieces of the two baseline methods (A: single_prompt, B: chunked_checklist).

Owner: Evaluation & Testing.

Both baselines use the same LLM client, the same 12-category taxonomy and the same
verdict fields as Method C, so the three methods differ only in how they ask.
"""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field, model_validator

from src.analysis.llm_client import estimate_cost_usd
from src.analysis.schemas import RiskCategory
from src.schemas import ClauseRisk, Usage


class ClauseVerdict(BaseModel):
    """One clause verdict as the model returns it."""

    model_config = ConfigDict(extra="forbid")

    is_risky: bool
    risk_categories: list[RiskCategory] = Field(default_factory=list)
    evidence_quote: str = Field(
        default="", description="Verbatim quote copied from the clause text."
    )
    explanation_tr: str = Field(
        default="", description="Plain-Turkish reason why the clause is risky."
    )
    safer_alternative_tr: str = Field(
        default="", description="Fairer Turkish wording for the clause."
    )

    @model_validator(mode="after")
    def _consistent(self) -> "ClauseVerdict":
        if self.is_risky:
            if not self.risk_categories:
                raise ValueError("risk_categories must not be empty when is_risky is true.")
            if not self.evidence_quote.strip():
                raise ValueError("evidence_quote must not be empty when is_risky is true.")
        elif self.risk_categories:
            raise ValueError("risk_categories must be empty when is_risky is false.")
        return self


def quote_in_text(quote: str, text: str) -> bool:
    """True if the quote appears in the text, ignoring differences in whitespace."""
    return " ".join(quote.split()) in " ".join(text.split())


def to_clause_risk(clause_id: str, verdict: ClauseVerdict) -> ClauseRisk:
    """Convert a model verdict to the shared ClauseRisk schema used by the pipeline."""
    risky = verdict.is_risky
    return ClauseRisk(
        clause_id=clause_id,
        is_risky=risky,
        risk_categories=[c.value for c in verdict.risk_categories] if risky else [],
        evidence_quote=verdict.evidence_quote if risky else "",
        explanation_tr=verdict.explanation_tr if risky else "",
        safer_alternative_tr=verdict.safer_alternative_tr if risky else "",
    )


def make_usage(model_name: str, prompt_tokens: int, completion_tokens: int, retries: int) -> Usage:
    """Usage record; cost uses the same price table as Method C."""
    return Usage(
        prompt_tokens=prompt_tokens,
        completion_tokens=completion_tokens,
        usd_cost=estimate_cost_usd(model_name, prompt_tokens, completion_tokens),
        model_name=model_name,
        retries=retries,
    )
