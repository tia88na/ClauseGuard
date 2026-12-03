"""Two-stage Extractor + Critic contract risk analysis pipeline (Method C).

Flow per aggregated clause (excluding preamble):
  1. Stage 1 (Extractor): recall-oriented risk candidate detection + verbatim quote.
  2. Code-level Guardrail: verify evidence_quote against clause raw_text (triggers
     self-correction retry inside StructuredLLMClient if ungrounded).
  3. Stage 2 (Critic): precision-oriented verification for risky candidates (or all
     clauses when always_run_critic=True). Filters false positives, verifies categories,
     writes plain-Turkish explanation and safer alternative wording.
  4. Offset Grounding: compute deterministic Python + UTF-16 spans for Next.js UI.
"""

from __future__ import annotations

import argparse
import json
import time
from pathlib import Path
from typing import Any

from src.analysis.document_utils import group_clauses, verify_and_locate_quote
from src.analysis.llm_client import (
    StructuredClientProtocol,
    StructuredLLMClient,
    estimate_cost_usd,
)
from src.analysis.prompts import (
    CRITIC_SYSTEM_PROMPT,
    EXTRACTOR_SYSTEM_PROMPT,
    build_critic_user_prompt,
    build_extractor_user_prompt,
)
from src.analysis.schemas import (
    AnalysisMethod,
    AnalysisMetrics,
    ClauseGroup,
    ClauseRiskResult,
    CriticClauseOutput,
    CriticVerdict,
    DocumentAnalysisResult,
    ExtractorClauseOutput,
    Severity,
)


class TwoStageAnalyzer:
    """Runs the Extractor + Critic pipeline over a processed ClauseGuard document."""

    def __init__(
        self,
        client: StructuredClientProtocol | None = None,
        *,
        model_name: str | None = None,
        always_run_critic: bool = False,
        strict_quote_grounding: bool = True,
    ) -> None:
        self.client: StructuredClientProtocol = client or StructuredLLMClient(
            model_name=model_name
        )
        self.always_run_critic = always_run_critic
        self.strict_quote_grounding = strict_quote_grounding

    def _make_quote_validator(
        self, clause: ClauseGroup, document_raw_text: str
    ):
        def _validate(output: ExtractorClauseOutput | CriticClauseOutput) -> str | None:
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
        """Run Stage 1 (Extractor) and conditionally Stage 2 (Critic) on one clause."""
        step_metrics = AnalysisMetrics()
        quote_validator = self._make_quote_validator(clause, document_raw_text)

        # --- Stage 1: Extractor ---
        ext_call = self.client.parse_structured(
            system_prompt=EXTRACTOR_SYSTEM_PROMPT,
            user_prompt=build_extractor_user_prompt(
                clause=clause,
                perspective=perspective,
                preamble_context=preamble_context,
            ),
            response_model=ExtractorClauseOutput,
            post_validator=quote_validator,
        )
        extractor_out = ext_call.parsed
        step_metrics.extractor_calls += 1
        step_metrics.prompt_tokens += ext_call.prompt_tokens
        step_metrics.completion_tokens += ext_call.completion_tokens
        step_metrics.retry_count += ext_call.retries

        # Short-circuit safe clauses unless always_run_critic is enabled
        if not extractor_out.is_risky and not self.always_run_critic:
            result = ClauseRiskResult(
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
                critic_verdict=CriticVerdict.CONFIRMED_SAFE,
                critic_notes_tr="Aşama 1 risk adayı tespit etmedi; güvenli olarak onaylandı.",
                extractor_initial_risky=False,
            )
            step_metrics.total_tokens = (
                step_metrics.prompt_tokens + step_metrics.completion_tokens
            )
            step_metrics.estimated_cost_usd = estimate_cost_usd(
                self.client.model_name,
                step_metrics.prompt_tokens,
                step_metrics.completion_tokens,
            )
            return result, step_metrics

        # --- Stage 2: Critic ---
        critic_call = self.client.parse_structured(
            system_prompt=CRITIC_SYSTEM_PROMPT,
            user_prompt=build_critic_user_prompt(
                clause=clause,
                extractor_output=extractor_out,
                perspective=perspective,
                preamble_context=preamble_context,
            ),
            response_model=CriticClauseOutput,
            post_validator=quote_validator,
        )
        critic_out = critic_call.parsed
        step_metrics.critic_calls += 1
        step_metrics.prompt_tokens += critic_call.prompt_tokens
        step_metrics.completion_tokens += critic_call.completion_tokens
        step_metrics.retry_count += critic_call.retries

        if extractor_out.is_risky and not critic_out.is_risky:
            step_metrics.false_positives_filtered += 1

        evidence_span = (
            verify_and_locate_quote(
                critic_out.evidence_quote, clause, document_raw_text
            )
            if critic_out.is_risky
            else None
        )

        result = ClauseRiskResult(
            document_id=document_id,
            clause_id=clause.clause_id,
            clause_index=clause.clause_index,
            heading=clause.heading,
            clause_text=clause.text,
            is_risky=critic_out.is_risky,
            risk_categories=critic_out.risk_categories,
            evidence_quote=critic_out.evidence_quote if critic_out.is_risky else "",
            explanation_tr=critic_out.explanation_tr if critic_out.is_risky else "",
            safer_alternative_tr=(
                critic_out.safer_alternative_tr if critic_out.is_risky else ""
            ),
            severity=critic_out.severity,
            evidence_span=evidence_span,
            clause_char_start=clause.char_start,
            clause_char_end=clause.char_end,
            clause_utf16_start=clause.utf16_start,
            clause_utf16_end=clause.utf16_end,
            pages=clause.pages,
            critic_verdict=critic_out.verdict,
            critic_notes_tr=critic_out.critic_notes_tr,
            extractor_initial_risky=extractor_out.is_risky,
        )
        step_metrics.total_tokens = (
            step_metrics.prompt_tokens + step_metrics.completion_tokens
        )
        step_metrics.estimated_cost_usd = estimate_cost_usd(
            self.client.model_name,
            step_metrics.prompt_tokens,
            step_metrics.completion_tokens,
        )
        return result, step_metrics

    def analyze_document(
        self,
        document: dict[str, Any],
        *,
        perspective: str,
        include_raw_text: bool = True,
    ) -> DocumentAnalysisResult:
        """Analyze all non-preamble clauses in a processed ClauseGuard document."""
        start_time = time.perf_counter()
        document_id: str = document["document_id"]
        document_raw_text: str = document.get("raw_text", "")
        source_name: str | None = document.get("source_name")
        doc_warnings: list[str] = list(document.get("warnings", []))

        preamble_context, clauses = group_clauses(document)

        results: list[ClauseRiskResult] = []
        agg_metrics = AnalysisMetrics()

        for clause in clauses:
            clause_result, step_metrics = self.analyze_clause(
                document_id=document_id,
                clause=clause,
                document_raw_text=document_raw_text,
                perspective=perspective,
                preamble_context=preamble_context,
            )
            results.append(clause_result)

            agg_metrics.prompt_tokens += step_metrics.prompt_tokens
            agg_metrics.completion_tokens += step_metrics.completion_tokens
            agg_metrics.retry_count += step_metrics.retry_count
            agg_metrics.extractor_calls += step_metrics.extractor_calls
            agg_metrics.critic_calls += step_metrics.critic_calls
            agg_metrics.false_positives_filtered += (
                step_metrics.false_positives_filtered
            )

        agg_metrics.total_tokens = (
            agg_metrics.prompt_tokens + agg_metrics.completion_tokens
        )
        agg_metrics.latency_ms = round((time.perf_counter() - start_time) * 1000.0, 2)
        agg_metrics.estimated_cost_usd = estimate_cost_usd(
            self.client.model_name,
            agg_metrics.prompt_tokens,
            agg_metrics.completion_tokens,
        )

        risky_count = sum(1 for r in results if r.is_risky)

        return DocumentAnalysisResult(
            document_id=document_id,
            source_name=source_name,
            method=AnalysisMethod.TWO_STAGE_EXTRACTOR_CRITIC,
            model_name=self.client.model_name,
            perspective=perspective,
            total_clauses=len(results),
            risky_clause_count=risky_count,
            clauses=results,
            warnings=doc_warnings,
            metrics=agg_metrics,
            raw_text=document_raw_text if include_raw_text else None,
        )


def analyze_document(
    document: dict[str, Any],
    perspective: str,
    *,
    client: StructuredClientProtocol | None = None,
    model_name: str | None = None,
    always_run_critic: bool = False,
    strict_quote_grounding: bool = True,
    include_raw_text: bool = True,
) -> DocumentAnalysisResult:
    """Convenience entry point for src/eval/run_eval.py, src/pipeline.py, and API."""
    analyzer = TwoStageAnalyzer(
        client=client,
        model_name=model_name,
        always_run_critic=always_run_critic,
        strict_quote_grounding=strict_quote_grounding,
    )
    return analyzer.analyze_document(
        document,
        perspective=perspective,
        include_raw_text=include_raw_text,
    )


def _load_input_document(input_path: Path, language: str = "tr") -> dict[str, Any]:
    if input_path.suffix.lower() == ".json":
        return json.loads(input_path.read_text(encoding="utf-8"))
    from data import process_document

    return process_document(input_path, language=language)


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Run ClauseGuard two-stage (Extractor + Critic) analysis."
    )
    parser.add_argument(
        "input_path",
        type=Path,
        help="Path to a processed JSON file (e.g. data/processed/kira_01.json) or PDF/DOCX/TXT.",
    )
    parser.add_argument(
        "--perspective",
        default="kiracı",
        help="Party perspective for risk analysis (e.g. kiracı, müşteri, bilgiyi alan).",
    )
    parser.add_argument(
        "--model",
        default=None,
        help="Override MODEL_NAME from .env (default: gemini-3.5-flash-lite).",
    )
    parser.add_argument(
        "--always-critic",
        action="store_true",
        help="Run Stage 2 Critic even when Stage 1 marks a clause safe.",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Optional output JSON path. Prints to stdout if omitted.",
    )
    args = parser.parse_args()

    document = _load_input_document(args.input_path)
    result = analyze_document(
        document,
        perspective=args.perspective,
        model_name=args.model,
        always_run_critic=args.always_critic,
    )
    rendered = result.model_dump_json(indent=2)
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(rendered, encoding="utf-8")
        print(
            f"Saved analysis ({result.risky_clause_count}/{result.total_clauses} risky clauses, "
            f"{result.metrics.latency_ms:.0f} ms, ${result.metrics.estimated_cost_usd:.5f}) -> {args.output}"
        )
    else:
        print(rendered)


if __name__ == "__main__":
    main()
