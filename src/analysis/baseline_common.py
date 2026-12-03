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


# --- Class interface used by src/api.py and src/analysis/__init__.py -------------------
# The API calls analyzer.analyze_document(document, perspective=..., include_raw_text=...)
# and expects a DocumentAnalysisResult. These helpers run a baseline's own analyze()
# and convert its verdicts to that format; the method logic itself is unchanged.


def build_document_result(document, *, perspective, method, client, analyze_fn,
                          include_raw_text=True):
    """Run analyze_fn(clauses, document_context) and return a DocumentAnalysisResult.

    analyze_fn returns (list[ClauseRisk], Usage, number_of_llm_calls).
    """
    import time

    from src.analysis.document_utils import group_clauses, verify_and_locate_quote
    from src.analysis.schemas import (
        AnalysisMetrics,
        ClauseRiskResult,
        DocumentAnalysisResult,
        Severity,
    )

    start = time.perf_counter()
    raw_text = document.get("raw_text", "")
    _, groups = group_clauses(document)
    clauses = [{"clause_id": g.clause_id, "heading": g.heading, "raw_text": g.raw_text} for g in groups]
    verdicts, usage, calls = analyze_fn(clauses, raw_text)
    by_id = {v.clause_id: v for v in verdicts}

    results = []
    for g in groups:
        v = by_id[g.clause_id]
        results.append(ClauseRiskResult(
            document_id=document["document_id"],
            clause_id=g.clause_id,
            clause_index=g.clause_index,
            heading=g.heading,
            clause_text=g.text,
            is_risky=v.is_risky,
            risk_categories=v.risk_categories,
            evidence_quote=v.evidence_quote,
            explanation_tr=v.explanation_tr,
            safer_alternative_tr=v.safer_alternative_tr,
            # The baselines do not rate severity; the UI shows risky clauses without one.
            severity=Severity.NONE,
            evidence_span=verify_and_locate_quote(v.evidence_quote, g, raw_text) if v.is_risky else None,
            clause_char_start=g.char_start,
            clause_char_end=g.char_end,
            clause_utf16_start=g.utf16_start,
            clause_utf16_end=g.utf16_end,
            pages=g.pages,
        ))

    metrics = AnalysisMetrics(
        latency_ms=round((time.perf_counter() - start) * 1000.0, 2),
        prompt_tokens=usage.prompt_tokens,
        completion_tokens=usage.completion_tokens,
        total_tokens=usage.prompt_tokens + usage.completion_tokens,
        estimated_cost_usd=estimate_cost_usd(client.model_name, usage.prompt_tokens, usage.completion_tokens),
        retry_count=usage.retries,
        extractor_calls=calls,
        critic_calls=0,
    )
    return DocumentAnalysisResult(
        document_id=document["document_id"],
        source_name=document.get("source_name"),
        method=method,
        model_name=client.model_name,
        perspective=perspective,
        total_clauses=len(results),
        risky_clause_count=sum(r.is_risky for r in results),
        clauses=results,
        warnings=list(document.get("warnings", [])),
        metrics=metrics,
        raw_text=raw_text if include_raw_text else None,
    )
