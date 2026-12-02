"""Method A — Single Prompt contract risk analysis pipeline.

Sends the entire contract (preamble + all aggregated clauses with their clause_ids)
in a single LLM call and maps the structured response back to ClauseRiskResult items
with deterministic character and UTF-16 highlight offsets.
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
    SINGLE_PROMPT_SYSTEM_PROMPT,
    build_single_prompt_user_prompt,
)
from src.analysis.schemas import (
    AnalysisMethod,
    AnalysisMetrics,
    ClauseGroup,
    ClauseRiskResult,
    DocumentAnalysisResult,
    Severity,
    SinglePromptClauseItem,
    SinglePromptDocumentOutput,
)


class SinglePromptAnalyzer:
    """Method A: evaluates the entire contract in 1 LLM call."""

    def __init__(
        self,
        client: StructuredClientProtocol | None = None,
        *,
        model_name: str | None = None,
        strict_quote_grounding: bool = False,
    ) -> None:
        self.client: StructuredClientProtocol = client or StructuredLLMClient(
            model_name=model_name
        )
        self.strict_quote_grounding = strict_quote_grounding

    def _make_validator(
        self, clauses: list[ClauseGroup], document_raw_text: str
    ):
        clause_map = {c.clause_id: c for c in clauses}

        def _validate(output: SinglePromptDocumentOutput) -> str | None:
            if not self.strict_quote_grounding:
                return None
            for item in output.clauses:
                if item.is_risky and item.clause_id in clause_map:
                    span = verify_and_locate_quote(
                        item.evidence_quote,
                        clause_map[item.clause_id],
                        document_raw_text,
                    )
                    if span is None:
                        return (
                            f"clause '{item.clause_id}' için evidence_quote "
                            f"('{item.evidence_quote}') madde metninde birebir bulunamadı."
                        )
            return None

        return _validate

    def analyze_document(
        self,
        document: dict[str, Any],
        *,
        perspective: str,
        include_raw_text: bool = True,
    ) -> DocumentAnalysisResult:
        """Analyze all non-preamble clauses in a single LLM call."""
        start_time = time.perf_counter()
        document_id: str = document["document_id"]
        document_raw_text: str = document.get("raw_text", "")
        source_name: str | None = document.get("source_name")
        doc_warnings: list[str] = list(document.get("warnings", []))

        preamble_context, clauses = group_clauses(document)

        call_res = self.client.parse_structured(
            system_prompt=SINGLE_PROMPT_SYSTEM_PROMPT,
            user_prompt=build_single_prompt_user_prompt(
                clauses=clauses,
                perspective=perspective,
                preamble_context=preamble_context,
            ),
            response_model=SinglePromptDocumentOutput,
            post_validator=self._make_validator(clauses, document_raw_text),
        )

        by_id: dict[str, SinglePromptClauseItem] = {
            item.clause_id: item for item in call_res.parsed.clauses
        }

        results: list[ClauseRiskResult] = []
        for clause in clauses:
            item = by_id.get(clause.clause_id)
            if item is None or not item.is_risky:
                results.append(
                    ClauseRiskResult(
                        document_id=document_id,
                        clause_id=clause.clause_id,
                        clause_index=clause.clause_index,
                        heading=clause.heading,
                        clause_text=clause.text,
                        is_risky=False,
                        risk_categories=[],
                        evidence_quote="",
                        explanation_tr="",
                        safer_alternative_tr="",
                        severity=Severity.NONE,
                        evidence_span=None,
                        clause_char_start=clause.char_start,
                        clause_char_end=clause.char_end,
                        clause_utf16_start=clause.utf16_start,
                        clause_utf16_end=clause.utf16_end,
                        pages=clause.pages,
                    )
                )
            else:
                evidence_span = verify_and_locate_quote(
                    item.evidence_quote, clause, document_raw_text
                )
                results.append(
                    ClauseRiskResult(
                        document_id=document_id,
                        clause_id=clause.clause_id,
                        clause_index=clause.clause_index,
                        heading=clause.heading,
                        clause_text=clause.text,
                        is_risky=True,
                        risk_categories=item.risk_categories,
                        evidence_quote=item.evidence_quote,
                        explanation_tr=item.explanation_tr,
                        safer_alternative_tr=item.safer_alternative_tr,
                        severity=item.severity,
                        evidence_span=evidence_span,
                        clause_char_start=clause.char_start,
                        clause_char_end=clause.char_end,
                        clause_utf16_start=clause.utf16_start,
                        clause_utf16_end=clause.utf16_end,
                        pages=clause.pages,
                    )
                )

        total_tokens = call_res.prompt_tokens + call_res.completion_tokens
        latency_ms = round((time.perf_counter() - start_time) * 1000.0, 2)
        metrics = AnalysisMetrics(
            latency_ms=latency_ms,
            prompt_tokens=call_res.prompt_tokens,
            completion_tokens=call_res.completion_tokens,
            total_tokens=total_tokens,
            estimated_cost_usd=estimate_cost_usd(
                self.client.model_name,
                call_res.prompt_tokens,
                call_res.completion_tokens,
            ),
            retry_count=call_res.retries,
            extractor_calls=1,
            critic_calls=0,
            false_positives_filtered=0,
        )

        return DocumentAnalysisResult(
            document_id=document_id,
            source_name=source_name,
            method=AnalysisMethod.SINGLE_PROMPT,
            model_name=self.client.model_name,
            perspective=perspective,
            total_clauses=len(results),
            risky_clause_count=sum(1 for r in results if r.is_risky),
            clauses=results,
            warnings=doc_warnings,
            metrics=metrics,
            raw_text=document_raw_text if include_raw_text else None,
        )


def _register_pipeline_adapter() -> None:
    """Register Method A with src/pipeline.py's analyzer registry."""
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
        analyzer = SinglePromptAnalyzer()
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

    register_analyzer("single_prompt")(_run)
    main_mod = sys.modules.get("__main__")
    main_reg = getattr(main_mod, "register_analyzer", None)
    if callable(main_reg) and main_reg is not register_analyzer:
        main_reg("single_prompt")(_run)


_register_pipeline_adapter()
