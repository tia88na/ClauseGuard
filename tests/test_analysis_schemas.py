"""Unit tests for Phase 1: Pydantic schemas, clause grouping, and quote grounding."""

from __future__ import annotations

import json
import unittest
from pathlib import Path

from pydantic import ValidationError

from src.analysis.document_utils import (
    group_clauses,
    python_index_to_utf16,
    verify_and_locate_quote,
)
from src.analysis.schemas import (
    RISK_CATEGORY_DESCRIPTIONS,
    AnalysisMethod,
    ClauseRiskResult,
    CriticClauseOutput,
    CriticVerdict,
    DocumentAnalysisResult,
    ExtractorClauseOutput,
    RiskCategory,
    Severity,
)

ROOT = Path(__file__).resolve().parents[1]


class SchemaValidationTests(unittest.TestCase):
    def test_all_twelve_categories_have_descriptions(self) -> None:
        self.assertEqual(len(RiskCategory), 12)
        self.assertEqual(set(RiskCategory), set(RISK_CATEGORY_DESCRIPTIONS.keys()))

    def test_extractor_valid_risky_output(self) -> None:
        out = ExtractorClauseOutput(
            is_risky=True,
            risk_categories=[RiskCategory.UNILATERAL_CHANGE],
            evidence_quote="istediği tarihte ve istediği oranda tek taraflı artırabilir",
            initial_reason_tr="Kiraya verene sınırsız tek taraflı zam yetkisi veriyor.",
            confidence=0.95,
        )
        self.assertTrue(out.is_risky)
        self.assertEqual(out.risk_categories, [RiskCategory.UNILATERAL_CHANGE])

    def test_extractor_rejects_risky_without_quote_or_category(self) -> None:
        with self.assertRaises(ValidationError):
            ExtractorClauseOutput(
                is_risky=True,
                risk_categories=[],
                evidence_quote="bazı metin",
                initial_reason_tr="neden",
                confidence=0.8,
            )
        with self.assertRaises(ValidationError):
            ExtractorClauseOutput(
                is_risky=True,
                risk_categories=[RiskCategory.UNLIMITED_LIABILITY],
                evidence_quote="   ",
                initial_reason_tr="neden",
                confidence=0.8,
            )

    def test_extractor_rejects_safe_with_categories(self) -> None:
        with self.assertRaises(ValidationError):
            ExtractorClauseOutput(
                is_risky=False,
                risk_categories=[RiskCategory.BLANKET_WAIVER],
                evidence_quote="",
                initial_reason_tr="",
                confidence=0.9,
            )

    def test_critic_valid_confirmed_and_filtered_outputs(self) -> None:
        confirmed = CriticClauseOutput(
            verdict=CriticVerdict.CONFIRMED,
            is_risky=True,
            risk_categories=[RiskCategory.UNILATERAL_CHANGE],
            severity=Severity.HIGH,
            evidence_quote="tek taraflı artırabilir",
            explanation_tr="Kiracı onayı veya yasal üst sınır olmadan kira artışı yapılabiliyor.",
            safer_alternative_tr=(
                "Kira artışı yılda bir kez ve yasal TÜFE üst sınırını aşmamak üzere yapılır."
            ),
            critic_notes_tr="Extractor bulgusu doğrulandı.",
        )
        self.assertTrue(confirmed.is_risky)

        filtered = CriticClauseOutput(
            verdict=CriticVerdict.REJECTED_FALSE_POSITIVE,
            is_risky=False,
            risk_categories=[],
            severity=Severity.NONE,
            evidence_quote="",
            explanation_tr="",
            safer_alternative_tr="",
            critic_notes_tr="Standart karşılıklı bildirim maddesi, risk yok.",
        )
        self.assertFalse(filtered.is_risky)

    def test_critic_rejects_contradictory_verdict_and_severity(self) -> None:
        with self.assertRaises(ValidationError):
            CriticClauseOutput(
                verdict=CriticVerdict.REJECTED_FALSE_POSITIVE,
                is_risky=True,
                risk_categories=[RiskCategory.UNILATERAL_CHANGE],
                severity=Severity.HIGH,
                evidence_quote="metin",
                explanation_tr="açıklama",
                safer_alternative_tr="alternatif",
            )
        with self.assertRaises(ValidationError):
            CriticClauseOutput(
                verdict=CriticVerdict.CONFIRMED,
                is_risky=True,
                risk_categories=[RiskCategory.UNILATERAL_CHANGE],
                severity=Severity.NONE,
                evidence_quote="metin",
                explanation_tr="açıklama",
                safer_alternative_tr="alternatif",
            )


class DocumentUtilsTests(unittest.TestCase):
    def test_group_clauses_on_kira_01_excludes_preamble(self) -> None:
        doc = json.loads((ROOT / "data/processed/kira_01.json").read_text(encoding="utf-8"))
        preamble, clauses = group_clauses(doc)

        self.assertIn("Konut Kullanım Sözleşmesi", preamble)
        self.assertEqual(len(clauses), 8)
        self.assertTrue(all(c.kind != "preamble" for c in clauses))
        self.assertEqual(clauses[0].heading, "Madde 1")
        self.assertEqual(clauses[2].heading, "Madde 3")

    def test_verify_and_locate_quote_exact_and_whitespace_fallback(self) -> None:
        doc = json.loads((ROOT / "data/processed/kira_01.json").read_text(encoding="utf-8"))
        _, clauses = group_clauses(doc)
        madde_3 = clauses[2]

        exact_quote = "istediği tarihte ve istediği oranda tek taraflı artırabilir."
        span = verify_and_locate_quote(exact_quote, madde_3, doc["raw_text"])
        self.assertIsNotNone(span)
        assert span is not None
        self.assertEqual(span.match_type, "exact_raw")
        self.assertEqual(doc["raw_text"][span.char_start : span.char_end], exact_quote)

        # Simulate whitespace mismatch across line break
        spaced_quote = "Madde 3 - Bedelin değiştirilmesi Kiraya veren, kira bedelini"
        span_norm = verify_and_locate_quote(spaced_quote, madde_3, doc["raw_text"])
        self.assertIsNotNone(span_norm)
        assert span_norm is not None
        self.assertEqual(span_norm.match_type, "normalized_fallback")

        # Hallucinated quote must return None
        hallucinated = verify_and_locate_quote(
            "bu ifade sözleşmede hiç geçmiyor", madde_3, doc["raw_text"]
        )
        self.assertIsNone(hallucinated)

    def test_utf16_offset_handles_supplementary_unicode(self) -> None:
        # Emoji takes 1 Python code point but 2 UTF-16 code units in JavaScript
        text = "A🚀B"
        self.assertEqual(python_index_to_utf16(text, 0), 0)
        self.assertEqual(python_index_to_utf16(text, 1), 1)
        self.assertEqual(python_index_to_utf16(text, 2), 3)
        self.assertEqual(python_index_to_utf16(text, 3), 4)

    def test_document_analysis_result_serializes_cleanly_for_nextjs(self) -> None:
        result = DocumentAnalysisResult(
            document_id="doc_e6e48622169b90d119df",
            source_name="kira_01.txt",
            method=AnalysisMethod.TWO_STAGE_EXTRACTOR_CRITIC,
            model_name="gpt-4o-mini",
            perspective="kiracı",
            total_clauses=1,
            risky_clause_count=1,
            clauses=[
                ClauseRiskResult(
                    document_id="doc_e6e48622169b90d119df",
                    clause_id="doc_e6e48622169b90d119df:c0004",
                    clause_index=4,
                    heading="Madde 3",
                    clause_text="Kiraya veren kira bedelini tek taraflı artırabilir.",
                    is_risky=True,
                    risk_categories=[RiskCategory.UNILATERAL_CHANGE],
                    evidence_quote="tek taraflı artırabilir",
                    explanation_tr="Kiracı onayı olmadan zam yapılabilir.",
                    safer_alternative_tr="Artış yasal TÜFE oranıyla sınırlıdır.",
                    severity=Severity.HIGH,
                    clause_char_start=413,
                    clause_char_end=562,
                    clause_utf16_start=413,
                    clause_utf16_end=562,
                    critic_verdict=CriticVerdict.CONFIRMED,
                    extractor_initial_risky=True,
                )
            ],
        )
        payload = json.loads(result.model_dump_json())
        self.assertEqual(payload["schema_version"], "1.0")
        self.assertEqual(payload["clauses"][0]["risk_categories"], ["unilateral_change"])


if __name__ == "__main__":
    unittest.main()
