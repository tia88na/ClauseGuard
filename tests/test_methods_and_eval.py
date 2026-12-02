"""Unit tests for Method A, Method B, paid-tier cost pricing, and src/eval/."""

from __future__ import annotations

import json
import unittest
from pathlib import Path
from typing import Callable, TypeVar

from fastapi.testclient import TestClient
from pydantic import BaseModel

from src.analysis import (
    AnalysisMethod,
    ChecklistClauseOutput,
    ChunkedChecklistAnalyzer,
    SinglePromptAnalyzer,
    SinglePromptClauseItem,
    SinglePromptDocumentOutput,
    TwoStageAnalyzer,
)
from src.analysis.llm_client import LLMCallResult, estimate_cost_usd
from src.analysis.schemas import (
    CriticClauseOutput,
    CriticVerdict,
    ExtractorClauseOutput,
    RiskCategory,
    Severity,
)
from src.api import app, get_analyzer
from src.eval.run_eval import evaluate_methods, render_markdown_report

T = TypeVar("T", bound=BaseModel)

ROOT = Path(__file__).resolve().parents[1]
KIRA_01_PATH = ROOT / "data" / "processed" / "kira_01.json"


class MultiMethodMockClient:
    """Deterministic mock supporting Method A, Method B, and Method C outputs."""

    model_name = "gemini-3.8-flash"

    def parse_structured(
        self,
        *,
        system_prompt: str,
        user_prompt: str,
        response_model: type[T],
        post_validator: Callable[[T], str | None] | None = None,
    ) -> LLMCallResult[T]:
        if response_model is SinglePromptDocumentOutput:
            # Find clause_ids in prompt and mark those containing 'tek taraflı artırabilir'
            items: list[SinglePromptClauseItem] = []
            for block in user_prompt.split("[clause_id: ")[1:]:
                cid = block.split("]", 1)[0].split(" | ", 1)[0].strip()
                if "tek taraflı artırabilir" in block:
                    items.append(
                        SinglePromptClauseItem(
                            clause_id=cid,
                            is_risky=True,
                            risk_categories=[RiskCategory.UNILATERAL_CHANGE],
                            severity=Severity.HIGH,
                            evidence_quote="tek taraflı artırabilir.",
                            explanation_tr="Tek taraflı kira artışı riski.",
                            safer_alternative_tr="Kira artışı yasal TÜFE oranını aşamaz.",
                        )
                    )
                else:
                    items.append(SinglePromptClauseItem(clause_id=cid, is_risky=False))
            parsed: BaseModel = SinglePromptDocumentOutput(clauses=items)
            return LLMCallResult(
                parsed=parsed,  # type: ignore[arg-type]
                prompt_tokens=1200,
                completion_tokens=300,
                latency_ms=15.0,
                retries=0,
                model_name=self.model_name,
            )

        is_target = "tek taraflı artırabilir" in user_prompt
        if response_model is ChecklistClauseOutput:
            if is_target:
                parsed = ChecklistClauseOutput(
                    is_risky=True,
                    risk_categories=[RiskCategory.UNILATERAL_CHANGE],
                    severity=Severity.HIGH,
                    evidence_quote="tek taraflı artırabilir.",
                    explanation_tr="Tek taraflı kira artışı riski.",
                    safer_alternative_tr="Kira artışı yasal TÜFE oranını aşamaz.",
                )
            else:
                parsed = ChecklistClauseOutput(is_risky=False, severity=Severity.NONE)
        elif response_model is ExtractorClauseOutput:
            if is_target:
                parsed = ExtractorClauseOutput(
                    is_risky=True,
                    risk_categories=[RiskCategory.UNILATERAL_CHANGE],
                    evidence_quote="tek taraflı artırabilir.",
                    initial_reason_tr="Tek taraflı bedel artışı.",
                    confidence=0.95,
                )
            else:
                parsed = ExtractorClauseOutput(is_risky=False, confidence=0.92)
        else:
            parsed = CriticClauseOutput(
                verdict=CriticVerdict.CONFIRMED,
                is_risky=True,
                risk_categories=[RiskCategory.UNILATERAL_CHANGE],
                severity=Severity.HIGH,
                evidence_quote="tek taraflı artırabilir.",
                explanation_tr="Tek taraflı kira artışı riski.",
                safer_alternative_tr="Kira artışı yasal TÜFE oranını aşamaz.",
                critic_notes_tr="Risk doğrulandı.",
            )

        return LLMCallResult(
            parsed=parsed,  # type: ignore[arg-type]
            prompt_tokens=300,
            completion_tokens=90,
            latency_ms=10.0,
            retries=0,
            model_name=self.model_name,
        )


class MethodsAndEvalTests(unittest.TestCase):
    def setUp(self) -> None:
        self.kira_01 = json.loads(KIRA_01_PATH.read_text(encoding="utf-8"))
        self.mock_client = MultiMethodMockClient()

    def test_gemini_paid_tier_pricing_is_nonzero(self) -> None:
        cost = estimate_cost_usd("gemini-3.8-flash", 10_000, 2_000)
        self.assertGreater(cost, 0.0)
        # 10k * 0.15/1M + 2k * 0.60/1M = 0.0015 + 0.0012 = 0.0027
        self.assertAlmostEqual(cost, 0.0027, places=6)

    def test_method_a_single_prompt(self) -> None:
        analyzer = SinglePromptAnalyzer(client=self.mock_client)
        res = analyzer.analyze_document(self.kira_01, perspective="kiracı")
        self.assertEqual(res.method, AnalysisMethod.SINGLE_PROMPT)
        self.assertEqual(res.metrics.extractor_calls, 1)
        self.assertEqual(res.metrics.critic_calls, 0)
        self.assertEqual(res.total_clauses, 8)
        self.assertEqual(res.risky_clause_count, 1)
        self.assertGreater(res.metrics.estimated_cost_usd, 0.0)

    def test_method_b_chunked_checklist(self) -> None:
        analyzer = ChunkedChecklistAnalyzer(client=self.mock_client)
        res = analyzer.analyze_document(self.kira_01, perspective="kiracı")
        self.assertEqual(res.method, AnalysisMethod.CHUNKED_CHECKLIST)
        self.assertEqual(res.metrics.extractor_calls, 8)
        self.assertEqual(res.metrics.critic_calls, 0)
        self.assertEqual(res.total_clauses, 8)
        self.assertEqual(res.risky_clause_count, 1)
        self.assertGreater(res.metrics.estimated_cost_usd, 0.0)

    def test_api_supports_all_three_methods_and_pricing(self) -> None:
        app.dependency_overrides[get_analyzer] = lambda: TwoStageAnalyzer(
            client=self.mock_client
        )
        try:
            client = TestClient(app)
            for method in [
                "single_prompt",
                "chunked_checklist",
                "two_stage_extractor_critic",
            ]:
                res = client.post(f"/api/analyze-demo/kira_01?method={method}")
                self.assertEqual(res.status_code, 200)
                self.assertEqual(res.json()["method"], method)
                self.assertEqual(res.json()["risky_clause_count"], 1)

            pricing = client.get("/api/pricing")
            self.assertEqual(pricing.status_code, 200)
            self.assertIn("gemini-3.8-flash", pricing.json())
        finally:
            app.dependency_overrides.clear()

    def test_eval_runner_all_six_contracts(self) -> None:
        report = evaluate_methods(
            methods=[
                AnalysisMethod.SINGLE_PROMPT,
                AnalysisMethod.CHUNKED_CHECKLIST,
                AnalysisMethod.TWO_STAGE_EXTRACTOR_CRITIC,
            ],
            client=self.mock_client,
        )
        self.assertEqual(len(report["datasets"]), 6)
        self.assertEqual(len(report["methods"]), 3)
        for m in report["methods"]:
            self.assertEqual(m["documents_evaluated"], 6)
            self.assertEqual(m["total_clauses"], 48)
            self.assertEqual(m["gold_risky_clauses"], 18)
            self.assertGreater(m["total_cost_usd"], 0.0)
            self.assertIn("cost_formula", m["roi"])
            self.assertIn("time_formula", m["roi"])

        md = render_markdown_report(report)
        self.assertIn("Method Comparison (R5 & R6)", md)
        self.assertIn("Quantitative User Value & Cost Breakdown (R7)", md)


if __name__ == "__main__":
    unittest.main()
