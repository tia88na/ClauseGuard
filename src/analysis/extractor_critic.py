"""Integration adapter registering the Two-Stage (Extractor + Critic) pipeline
with src/pipeline.py's @register_analyzer("extractor_critic") registry.

Allows Team Leader / Evaluation / Streamlit / CLI to run:
    python -m src.pipeline data/demo_contracts/kira_01.txt --method extractor_critic
"""

from __future__ import annotations

import sys

from src.analysis.document_utils import python_index_to_utf16
from src.analysis.schemas import ClauseGroup as AnalysisClauseGroup
from src.analysis.two_stage import TwoStageAnalyzer
from src.pipeline import ClauseGroup, register_analyzer
from src.schemas import ClauseRisk, Usage


def _register_everywhere(name: str):
    """Register on both src.pipeline and __main__ (handles `python -m src.pipeline`)."""

    def _decorator(func):
        register_analyzer(name)(func)
        main_mod = sys.modules.get("__main__")
        main_reg = getattr(main_mod, "register_analyzer", None)
        if callable(main_reg) and main_reg is not register_analyzer:
            main_reg(name)(func)
        return func

    return _decorator


@_register_everywhere("extractor_critic")
def run(
    clauses: list[ClauseGroup],
    *,
    document_context: str,
    perspective: str,
) -> tuple[list[ClauseRisk], Usage]:
    """Execute Method C (Two-Stage Extractor + Critic) for src/pipeline.py."""
    analyzer = TwoStageAnalyzer()

    verdicts: list[ClauseRisk] = []
    prompt_tokens = 0
    completion_tokens = 0
    retries = 0
    usd_cost = 0.0

    for idx, item in enumerate(clauses, start=1):
        raw_clause = item.get("raw_text") or item.get("text", "")
        norm_clause = item.get("text") or raw_clause
        char_start = int(item.get("char_start", 0))
        char_end = int(item.get("char_end", len(raw_clause)))

        group = AnalysisClauseGroup(
            clause_id=item["clause_id"],
            clause_index=idx,
            kind="clause",
            heading=item.get("heading") or None,
            raw_text=raw_clause,
            text=norm_clause,
            char_start=char_start,
            char_end=char_end,
            utf16_start=0,
            utf16_end=python_index_to_utf16(raw_clause, len(raw_clause)),
            pages=list(item.get("pages") or []),
            part_count=1,
        )

        # Use a short prefix of document_context as preamble/header context
        preamble_preview = document_context[:400] if document_context else ""

        clause_res, step_metrics = analyzer.analyze_clause(
            document_id=item["clause_id"].split(":")[0],
            clause=group,
            document_raw_text=raw_clause,
            perspective=perspective,
            preamble_context=preamble_preview,
        )

        verdicts.append(
            ClauseRisk(
                clause_id=clause_res.clause_id,
                is_risky=clause_res.is_risky,
                risk_categories=[c.value for c in clause_res.risk_categories],
                evidence_quote=clause_res.evidence_quote,
                explanation_tr=clause_res.explanation_tr,
                safer_alternative_tr=clause_res.safer_alternative_tr,
            )
        )
        prompt_tokens += step_metrics.prompt_tokens
        completion_tokens += step_metrics.completion_tokens
        retries += step_metrics.retry_count
        usd_cost += step_metrics.estimated_cost_usd

    usage = Usage(
        prompt_tokens=prompt_tokens,
        completion_tokens=completion_tokens,
        usd_cost=round(usd_cost, 6),
        model_name=analyzer.client.model_name,
        retries=retries,
    )
    return verdicts, usage
