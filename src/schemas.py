"""Shared analysis output schema for ClauseGuard.

Owner: Team Leader / Integration. Every analysis method (A, B, C) must return
objects that validate against ClauseRisk, so that the interface, the evaluation
runner and the report all speak about the same fields.

This module makes no model call and reads no label file.
"""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, field_validator

SCHEMA_VERSION = "1.0"

# Categories used by the Turkish demo labels in data/labels/.
# Keep this list and the label files in sync; evaluation matches on these names.
RiskCategory = Literal[
    "unilateral_change",
    "unconditional_forfeiture",
    "unlimited_liability",
    "disproportionate_penalty",
    "broad_ip_transfer",
    "mandatory_disclosure_block",
    "blanket_waiver",
    "open_ended_payment",
    "asymmetric_termination",
    "unrestricted_access",
    "overbroad_noncompete",
    "unbounded_scope",
]

MethodName = Literal["single_prompt", "chunked_checklist", "extractor_critic"]


class ClauseRisk(BaseModel):
    """One clause-level verdict produced by an analysis method."""

    clause_id: str
    is_risky: bool
    risk_categories: list[RiskCategory] = Field(default_factory=list)
    evidence_quote: str = ""
    explanation_tr: str = ""
    safer_alternative_tr: str = ""

    @field_validator("risk_categories")
    @classmethod
    def _unique(cls, value: list[str]) -> list[str]:
        return list(dict.fromkeys(value))

    @field_validator("evidence_quote", "explanation_tr")
    @classmethod
    def _strip(cls, value: str) -> str:
        return value.strip()


class Usage(BaseModel):
    """Measured cost and latency for one analysis run. Never estimated."""

    latency_seconds: float = 0.0
    prompt_tokens: int = 0
    completion_tokens: int = 0
    usd_cost: float = 0.0
    model_name: str = ""
    retries: int = 0


class AnalysisResult(BaseModel):
    """What pipeline.analyze_contract returns and what the UI renders."""

    schema_version: str = SCHEMA_VERSION
    document_id: str
    source_name: str
    method: MethodName
    perspective: str
    clauses: list[ClauseRisk] = Field(default_factory=list)
    usage: Usage = Field(default_factory=Usage)
    warnings: list[str] = Field(default_factory=list)

    @property
    def risky_clause_ids(self) -> list[str]:
        return [c.clause_id for c in self.clauses if c.is_risky]
