"""Unit tests for Phase 4: FastAPI bridge endpoints for the Next.js frontend."""

from __future__ import annotations

import unittest
from typing import Callable, TypeVar

from fastapi.testclient import TestClient
from pydantic import BaseModel

from src.analysis.llm_client import LLMCallResult
from src.analysis.schemas import (
    CriticClauseOutput,
    CriticVerdict,
    ExtractorClauseOutput,
    RiskCategory,
    Severity,
)
from src.analysis.two_stage import TwoStageAnalyzer
from src.api import app, get_analyzer

T = TypeVar("T", bound=BaseModel)


class SimpleMockClient:
    """Marks clauses containing 'tek taraflı' as risky so API endpoints can be tested."""

    model_name = "gpt-4o-mini"

    def parse_structured(
        self,
        *,
        system_prompt: str,
        user_prompt: str,
        response_model: type[T],
        post_validator: Callable[[T], str | None] | None = None,
    ) -> LLMCallResult[T]:
        is_target = "tek taraflı artırabilir" in user_prompt
        if response_model is ExtractorClauseOutput:
            if is_target:
                parsed: BaseModel = ExtractorClauseOutput(
                    is_risky=True,
                    risk_categories=[RiskCategory.UNILATERAL_CHANGE],
                    evidence_quote="tek taraflı artırabilir.",
                    initial_reason_tr="Tek taraflı kira artışı yetkisi.",
                    confidence=0.96,
                )
            else:
                parsed = ExtractorClauseOutput(is_risky=False, confidence=0.94)
        else:
            parsed = CriticClauseOutput(
                verdict=CriticVerdict.CONFIRMED,
                is_risky=True,
                risk_categories=[RiskCategory.UNILATERAL_CHANGE],
                severity=Severity.HIGH,
                evidence_quote="tek taraflı artırabilir.",
                explanation_tr="Kiraya veren üst sınır olmadan tek taraflı zam yapabilir.",
                safer_alternative_tr="Kira artışı yılda bir kez yasal TÜFE sınırını aşamaz.",
                critic_notes_tr="Risk doğrulandı.",
            )
        return LLMCallResult(
            parsed=parsed,  # type: ignore[arg-type]
            prompt_tokens=150,
            completion_tokens=60,
            latency_ms=8.0,
            retries=0,
            model_name=self.model_name,
        )


class ApiEndpointTests(unittest.TestCase):
    def setUp(self) -> None:
        app.dependency_overrides[get_analyzer] = lambda: TwoStageAnalyzer(
            client=SimpleMockClient()
        )
        self.client = TestClient(app)

    def tearDown(self) -> None:
        app.dependency_overrides.clear()

    def test_health_and_metadata_endpoints(self) -> None:
        res = self.client.get("/health")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["status"], "ok")

        cats = self.client.get("/api/categories")
        self.assertEqual(cats.status_code, 200)
        self.assertEqual(len(cats.json()), 12)

        demos = self.client.get("/api/demo-contracts")
        self.assertEqual(demos.status_code, 200)
        ids = [d["dataset_id"] for d in demos.json()]
        self.assertIn("kira_01", ids)

    def test_analyze_demo_endpoint(self) -> None:
        res = self.client.post("/api/analyze-demo/kira_01")
        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertEqual(body["total_clauses"], 8)
        self.assertEqual(body["risky_clause_count"], 1)
        self.assertIsNotNone(body["raw_text"])

    def test_analyze_text_endpoint(self) -> None:
        sample = (
            "Kira Sözleşmesi\n\n"
            "Madde 1 - Bedel\n"
            "Kiraya veren bedeli istediği zaman tek taraflı artırabilir.\n"
        )
        res = self.client.post(
            "/api/analyze-text",
            json={"text": sample, "perspective": "kiracı"},
        )
        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertEqual(body["risky_clause_count"], 1)
        self.assertEqual(body["clauses"][0]["risk_categories"], ["unilateral_change"])

    def test_analyze_file_endpoint_txt_and_rejects_unsupported(self) -> None:
        txt_bytes = (
            "Madde 1 - Kira\nKiraya veren bedeli tek taraflı artırabilir.\n"
        ).encode("utf-8")
        res = self.client.post(
            "/api/analyze-file",
            files={"file": ("ornek.txt", txt_bytes, "text/plain")},
            data={"perspective": "kiracı"},
        )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["source_name"], "ornek.txt")
        self.assertEqual(res.json()["risky_clause_count"], 1)

        bad = self.client.post(
            "/api/analyze-file",
            files={"file": ("bad.exe", b"hello", "application/octet-stream")},
            data={"perspective": "kiracı"},
        )
        self.assertEqual(bad.status_code, 400)


if __name__ == "__main__":
    unittest.main()
