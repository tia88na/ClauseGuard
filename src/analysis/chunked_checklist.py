"""Method B — Chunked + Checklist contract risk analysis pipeline.

Evaluates the contract clause by clause (1 LLM call per clause) guided by the
12-category risk checklist, with verbatim quote grounding and deterministic
Python + UTF-16 highlight offsets, without a Stage 2 Critic pass.
"""

from __future__ import annotations

import time
from typing import Any

from src.analysis.document_utils import group_clauses, verify_and_locate_quote
from src.analysis.llm_client import (
    StructuredClientProtocol,
    StructuredLLMClient,
    estimate_cost_usd,
)
from src.analysis.prompts import (
    CHECKLIST_SYSTEM_PROMPT,
    build_checklist_user_prompt,
)
from src.analysis.schemas import (
    AnalysisMethod,
    AnalysisMetrics,
    ChecklistClauseOutput,
    ClauseGroup,
    ClauseRiskResult,
    DocumentAnalysisResult,
    Severity,
)


class ChunkedChecklistAnalyzer:
    """Method B: clause-by-clause checklist evaluation (1 LLM call per clause)."""

    def __init__(
        self,
        client: StructuredClientProtocol | None = None,
        *,
        model_name: str | None = None,
        strict_quote_grounding: bool = True,
    ) -> None:
        self.client: StructuredClientProtocol = client or StructuredLLMClient(
            model_name=model_name
        )
        self.strict_quote_grounding = strict_quote_grounding

    def _make_quote_validator(
        self, clause: ClauseGroup, document_raw_text: str
    ):
        def _validate(output: ChecklistClauseOutput) -> str | None:
            if not self.strict_quote_grounding or not output.is_risky:
                return None
            span = verify_and_locate_quote(
                output.evidence_quote, clause, document_raw_text
            )
            if span is None:
                return (
                    f"evidence_quote ('{output.evidence_quote}') madde metninde "
                    "birebir bulunamadı. Lütfen alıntıyı madde metninden değiştirmeden kopyala."
                )
            return None

        return _validate

    def analyze_clause(
        self,
        *,
        document_id: str,
        clause: ClauseGroup,
        document_raw_text: str,
        perspective: str,
        preamble_context: str = "",
    ) -> tuple[ClauseRiskResult, AnalysisMetrics]:
        """Evaluate a single clause against the 12-item risk checklist."""
        call_res = self.client.parse_structured(
            system_prompt=CHECKLIST_SYSTEM_PROMPT,
            user_prompt=build_checklist_user_prompt(
                clause=clause,
                perspective=perspective,
                preamble_context=preamble_context,
            ),
            response_model=ChecklistClauseOutput,
            post_validator=self._make_quote_validator(clause, document_raw_text),
        )
        out = call_res.parsed
        evidence_span = (
            verify_and_locate_quote(out.evidence_quote, clause, document_raw_text)
            if out.is_risky
            else None
        )

        result = ClauseRiskResult(
            document_id=document_id,
            clause_id=clause.clause_id,
            clause_index=clause.clause_index,
            heading=clause.heading,
            clause_text=clause.text,
            is_risky=out.is_risky,
            risk_categories=out.risk_categories,
            evidence_quote=out.evidence_quote if out.is_risky else "",
            explanation_tr=out.explanation_tr if out.is_risky else "",
            safer_alternative_tr=out.safer_alternative_tr if out.is_risky else "",
            severity=out.severity if out.is_risky else Severity.NONE,
            evidence_span=evidence_span,
            clause_char_start=clause.char_start,
            clause_char_end=clause.char_end,
            clause_utf16_start=clause.utf16_start,
            clause_utf16_end=clause.utf16_end,
            pages=clause.pages,
        )
        metrics = AnalysisMetrics(
            prompt_tokens=call_res.prompt_tokens,
            completion_tokens=call_res.completion_tokens,
            total_tokens=call_res.prompt_tokens + call_res.completion_tokens,
            retry_count=call_res.retries,
            extractor_calls=1,
            critic_calls=0,
            false_positives_filtered=0,
        )
        return result, metrics

    def analyze_document(
        self,
        document: dict[str, Any],
        *,
        perspective: str,
        include_raw_text: bool = True,
    ) -> DocumentAnalysisResult:
        """Analyze all non-preamble clauses one by one with the checklist prompt."""
        start_time = time.perf_counter()
        document_id: str = document["document_id"]
        document_raw_text: str = document.get("raw_text", "")
        source_name: str | None = document.get("source_name")
        doc_warnings: list[str] = list(document.get("warnings", []))

        preamble_context, clauses = group_clauses(document)

        results: list[ClauseRiskResult] = []
        agg = AnalysisMetrics()

        for clause in clauses:
            clause_res, step = self.analyze_clause(
                document_id=document_id,
                clause=clause,
                document_raw_text=document_raw_text,
                perspective=perspective,
                preamble_context=preamble_context,
            )
            results.append(clause_res)
            agg.prompt_tokens += step.prompt_tokens
            agg.completion_tokens += step.completion_tokens
            agg.retry_count += step.retry_count
            agg.extractor_calls += step.extractor_calls

        agg.total_tokens = agg.prompt_tokens + agg.completion_tokens
        agg.latency_ms = round((time.perf_counter() - start_time) * 1000.0, 2)
        agg.estimated_cost_usd = estimate_cost_usd(
            self.client.model_name,
            agg.prompt_tokens,
            agg.completion_tokens,
        )

        return DocumentAnalysisResult(
            document_id=document_id,
            source_name=source_name,
            method=AnalysisMethod.CHUNKED_CHECKLIST,
            model_name=self.client.model_name,
            perspective=perspective,
            total_clauses=len(results),
            risky_clause_count=sum(1 for r in results if r.is_risky),
            clauses=results,
            warnings=doc_warnings,
            metrics=agg,
            raw_text=document_raw_text if include_raw_text else None,
        )


def _register_pipeline_adapter() -> None:
    """Register Method B with src/pipeline.py's analyzer registry."""
    import sys

    from src.pipeline import ClauseGroup as PipelineClauseGroup
    from src.pipeline import register_analyzer
    from src.schemas import ClauseRisk, Usage

    def _run(
        clauses: list[PipelineClauseGroup],
        *,
        document_context: str,
        perspective: str,
    ) -> tuple[list[ClauseRisk], Usage]:
        doc_id = clauses[0]["clause_id"].split(":")[0] if clauses else "doc"
        synthetic_doc = {
            "document_id": doc_id,
            "source_name": f"{doc_id}.txt",
            "raw_text": document_context,
            "clauses": [
                {
                    "clause_id": c["clause_id"],
                    "clause_index": idx,
                    "kind": "clause",
                    "heading": c.get("heading") or None,
                    "raw_text": c.get("raw_text") or c.get("text", ""),
                    "text": c.get("text") or c.get("raw_text", ""),
                    "char_start": int(c.get("char_start", 0)),
                    "char_end": int(c.get("char_end", len(c.get("raw_text") or ""))),
                    "pages": list(c.get("pages") or []),
                }
                for idx, c in enumerate(clauses, start=1)
            ],
        }
        analyzer = ChunkedChecklistAnalyzer()
        res = analyzer.analyze_document(
            synthetic_doc, perspective=perspective, include_raw_text=False
        )
        verdicts = [
            ClauseRisk(
                clause_id=r.clause_id,
                is_risky=r.is_risky,
                risk_categories=[cat.value for cat in r.risk_categories],
                evidence_quote=r.evidence_quote,
                explanation_tr=r.explanation_tr,
                safer_alternative_tr=r.safer_alternative_tr,
            )
            for r in res.clauses
        ]
        usage = Usage(
            prompt_tokens=res.metrics.prompt_tokens,
            completion_tokens=res.metrics.completion_tokens,
            usd_cost=res.metrics.estimated_cost_usd,
            model_name=res.model_name,
            retries=res.metrics.retry_count,
        )
        return verdicts, usage

    register_analyzer("chunked_checklist")(_run)
    main_mod = sys.modules.get("__main__")
    main_reg = getattr(main_mod, "register_analyzer", None)
    if callable(main_reg) and main_reg is not register_analyzer:
        main_reg("chunked_checklist")(_run)


_register_pipeline_adapter()
