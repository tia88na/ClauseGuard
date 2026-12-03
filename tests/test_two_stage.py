"""Unit tests for Phase 2 & 3: Two-stage Extractor + Critic pipeline and retry logic."""

from __future__ import annotations

import json
import unittest
from pathlib import Path
from typing import Any, Callable, TypeVar

from pydantic import BaseModel

from src.analysis.llm_client import (
    GEMINI_OPENAI_BASE_URL,
    LLMCallResult,
    StructuredLLMClient,
    estimate_cost_usd,
)
from src.analysis.schemas import (
    AnalysisMethod,
    CriticClauseOutput,
    CriticVerdict,
    ExtractorClauseOutput,
    RiskCategory,
    Severity,
)
from src.analysis.two_stage import TwoStageAnalyzer, analyze_document

ROOT = Path(__file__).resolve().parents[1]
T = TypeVar("T", bound=BaseModel)


class MockStructuredClient:
    """Deterministic test double supporting post_validator self-correction retries."""

    def __init__(self, responses: list[BaseModel], model_name: str = "gpt-4o-mini") -> None:
        self._responses = list(responses)
        self.model_name = model_name
        self.call_log: list[dict[str, Any]] = []

    def parse_structured(
        self,
        *,
        system_prompt: str,
        user_prompt: str,
        response_model: type[T],
        post_validator: Callable[[T], str | None] | None = None,
    ) -> LLMCallResult[T]:
        retries = 0
        while True:
            if not self._responses:
                raise AssertionError(
                    f"MockStructuredClient ran out of responses for {response_model.__name__}"
                )
            candidate = self._responses.pop(0)
            self.call_log.append(
                {
                    "response_model": response_model.__name__,
                    "user_prompt_preview": user_prompt[:120],
                }
            )
            validated = response_model.model_validate(candidate.model_dump())
            if post_validator is not None:
                error = post_validator(validated)
                if error:
                    retries += 1
                    if retries > 2:
                        raise RuntimeError(f"Exceeded mock retries: {error}")
                    continue
            return LLMCallResult(
                parsed=validated,
                prompt_tokens=200,
                completion_tokens=80,
                latency_ms=12.5,
                retries=retries,
                model_name=self.model_name,
            )


class TwoStagePipelineTests(unittest.TestCase):
    def setUp(self) -> None:
        self.kira_01 = json.loads(
            (ROOT / "data/processed/kira_01.json").read_text(encoding="utf-8")
        )

    def test_end_to_end_kira_01_with_false_positive_filtering(self) -> None:
        """Simulate all 8 clauses of kira_01:
        - Madde 1, 2, 4, 8: Extractor says safe -> Critic skipped.
        - Madde 3, 5, 7: Extractor says risky -> Critic confirms risky.
        - Madde 6 (Bildirim): Extractor flags false positive -> Critic rejects it.
        """
        responses: list[BaseModel] = [
            # Madde 1 (safe)
            ExtractorClauseOutput(is_risky=False, confidence=0.95),
            # Madde 2 (safe)
            ExtractorClauseOutput(is_risky=False, confidence=0.92),
            # Madde 3 (risky -> confirmed)
            ExtractorClauseOutput(
                is_risky=True,
                risk_categories=[RiskCategory.UNILATERAL_CHANGE],
                evidence_quote="istediği tarihte ve istediği oranda tek taraflı artırabilir.",
                initial_reason_tr="Tek taraflı sınırsız kira artışı yetkisi.",
                confidence=0.98,
            ),
            CriticClauseOutput(
                verdict=CriticVerdict.CONFIRMED,
                is_risky=True,
                risk_categories=[RiskCategory.UNILATERAL_CHANGE],
                severity=Severity.HIGH,
                evidence_quote="istediği tarihte ve istediği oranda tek taraflı artırabilir.",
                explanation_tr="Kiraya veren hiçbir sınır olmadan istediği zaman kira artışı yapabilir.",
                safer_alternative_tr="Kira bedeli yılda bir kez yasal TÜFE sınırını aşmamak üzere artırılır.",
                critic_notes_tr="Risk kategorisi ve alıntı doğrulandı.",
            ),
            # Madde 4 (safe)
            ExtractorClauseOutput(is_risky=False, confidence=0.96),
            # Madde 5 (risky -> confirmed)
            ExtractorClauseOutput(
                is_risky=True,
                risk_categories=[RiskCategory.UNCONDITIONAL_FORFEITURE],
                evidence_quote="verilen teminatın tamamı kiraya verene kalır; iade talep edilemez.",
                initial_reason_tr="Depozito koşulsuz alıkonuluyor.",
                confidence=0.97,
            ),
            CriticClauseOutput(
                verdict=CriticVerdict.CONFIRMED,
                is_risky=True,
                risk_categories=[RiskCategory.UNCONDITIONAL_FORFEITURE],
                severity=Severity.HIGH,
                evidence_quote="verilen teminatın tamamı kiraya verene kalır; iade talep edilemez.",
                explanation_tr="Kiracı tüm borçlarını ödese bile depozitosunu geri alamıyor.",
                safer_alternative_tr="Sözleşme sonunda borç ve hasar yoksa teminat 15 gün içinde iade edilir.",
                critic_notes_tr="Koşulsuz teminat tutma riski doğrulandı.",
            ),
            # Madde 6 (false positive by Extractor -> filtered by Critic)
            ExtractorClauseOutput(
                is_risky=True,
                risk_categories=[RiskCategory.OPEN_ENDED_PAYMENT],
                evidence_quote="Bakım talepleri yazılı olarak iletilir.",
                initial_reason_tr="Belirsiz süre ifadesi olabilir.",
                confidence=0.55,
            ),
            CriticClauseOutput(
                verdict=CriticVerdict.REJECTED_FALSE_POSITIVE,
                is_risky=False,
                risk_categories=[],
                severity=Severity.NONE,
                evidence_quote="",
                explanation_tr="",
                safer_alternative_tr="",
                critic_notes_tr="Standart karşılıklı bildirim prosedürü; risk yok.",
            ),
            # Madde 7 (risky -> confirmed)
            ExtractorClauseOutput(
                is_risky=True,
                risk_categories=[RiskCategory.UNLIMITED_LIABILITY],
                evidence_quote="kendi kusuru bulunmasa bile binada ve çevrede oluşan her türlü zararı tutar sınırı olmaksızın ödemeyi kabul eder.",
                initial_reason_tr="Kusursuz ve sınırsız tazminat yükümlülüğü.",
                confidence=0.99,
            ),
            CriticClauseOutput(
                verdict=CriticVerdict.CONFIRMED,
                is_risky=True,
                risk_categories=[RiskCategory.UNLIMITED_LIABILITY],
                severity=Severity.HIGH,
                evidence_quote="kendi kusuru bulunmasa bile binada ve çevrede oluşan her türlü zararı tutar sınırı olmaksızın ödemeyi kabul eder.",
                explanation_tr="Kiracı kendi hatası olmayan tüm bina zararlarını sınırsız ödemek zorunda kalıyor.",
                safer_alternative_tr="Kiracı yalnızca kendi kusuruyla verdiği ve belgelenen doğrudan zararlardan sorumludur.",
                critic_notes_tr="Sınırsız sorumluluk riski doğrulandı.",
            ),
            # Madde 8 (safe)
            ExtractorClauseOutput(is_risky=False, confidence=0.94),
        ]

        mock_client = MockStructuredClient(responses)
        result = analyze_document(self.kira_01, perspective="kiracı", client=mock_client)

        self.assertEqual(result.method, AnalysisMethod.TWO_STAGE_EXTRACTOR_CRITIC)
        self.assertEqual(result.total_clauses, 8)
        self.assertEqual(result.risky_clause_count, 3)
        self.assertEqual(result.metrics.extractor_calls, 8)
        self.assertEqual(result.metrics.critic_calls, 4)
        self.assertEqual(result.metrics.false_positives_filtered, 1)
        self.assertGreater(result.metrics.estimated_cost_usd, 0.0)

        # Verify clause_id preservation and verified spans on risky clauses
        risky_headings = [c.heading for c in result.clauses if c.is_risky]
        self.assertEqual(risky_headings, ["Madde 3", "Madde 5", "Madde 7"])
        for clause_res in result.clauses:
            self.assertTrue(clause_res.clause_id.startswith(self.kira_01["document_id"]))
            if clause_res.is_risky:
                self.assertIsNotNone(clause_res.evidence_span)
                assert clause_res.evidence_span is not None
                self.assertEqual(clause_res.evidence_span.match_type, "exact_raw")
                sliced = self.kira_01["raw_text"][
                    clause_res.evidence_span.char_start : clause_res.evidence_span.char_end
                ]
                self.assertEqual(sliced, clause_res.evidence_quote)

        # Verify Madde 6 shows Critic filtered Extractor's false positive
        madde_6 = result.clauses[5]
        self.assertEqual(madde_6.heading, "Madde 6")
        self.assertFalse(madde_6.is_risky)
        self.assertTrue(madde_6.extractor_initial_risky)
        self.assertEqual(madde_6.critic_verdict, CriticVerdict.REJECTED_FALSE_POSITIVE)

    def test_quote_grounding_triggers_self_correction_retry(self) -> None:
        """If Stage 1 hallucinates a quote, post_validator rejects it and retries."""
        single_clause_doc = {
            "document_id": self.kira_01["document_id"],
            "source_name": "kira_01.txt",
            "raw_text": self.kira_01["raw_text"],
            "warnings": [],
            "clauses": [self.kira_01["clauses"][3]],  # Madde 3
        }
        responses: list[BaseModel] = [
            # Attempt 1: hallucinated quote -> rejected by post_validator
            ExtractorClauseOutput(
                is_risky=True,
                risk_categories=[RiskCategory.UNILATERAL_CHANGE],
                evidence_quote="kiraya veren her ay yüzde elli zam yapar",
                initial_reason_tr="Uydurma alıntı",
                confidence=0.9,
            ),
            # Attempt 2: verbatim quote -> accepted
            ExtractorClauseOutput(
                is_risky=True,
                risk_categories=[RiskCategory.UNILATERAL_CHANGE],
                evidence_quote="istediği tarihte ve istediği oranda tek taraflı artırabilir.",
                initial_reason_tr="Tek taraflı artış yetkisi",
                confidence=0.95,
            ),
            # Stage 2 Critic
            CriticClauseOutput(
                verdict=CriticVerdict.CONFIRMED,
                is_risky=True,
                risk_categories=[RiskCategory.UNILATERAL_CHANGE],
                severity=Severity.HIGH,
                evidence_quote="istediği tarihte ve istediği oranda tek taraflı artırabilir.",
                explanation_tr="Kiracı onayı olmadan sınırsız zam yapılabiliyor.",
                safer_alternative_tr="Kira artışı yılda bir kez yasal üst sınırla yapılır.",
                critic_notes_tr="Doğrulandı.",
            ),
        ]

        mock_client = MockStructuredClient(responses)
        analyzer = TwoStageAnalyzer(client=mock_client, strict_quote_grounding=True)
        result = analyzer.analyze_document(single_clause_doc, perspective="kiracı")

        self.assertEqual(result.risky_clause_count, 1)
        self.assertEqual(result.metrics.retry_count, 1)
        self.assertIsNotNone(result.clauses[0].evidence_span)

    def test_gemini_client_defaults_and_paid_tier_pricing(self) -> None:
        client = StructuredLLMClient(
            provider="gemini",
            api_key="test-dummy-key",
            model_name="gemini-2.5-flash",
        )
        self.assertEqual(client.provider, "gemini")
        self.assertEqual(client.base_url, GEMINI_OPENAI_BASE_URL)
        self.assertEqual(client.model_name, "gemini-2.5-flash")
        self.assertAlmostEqual(
            estimate_cost_usd("gemini-2.5-flash", 10000, 2000), 0.0027, places=6
        )


if __name__ == "__main__":
    unittest.main()
