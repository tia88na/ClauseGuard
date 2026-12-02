"""Tests for the two baseline methods (A: single_prompt, B: chunked_checklist).

No API call is made: a mock client returns prepared answers.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from src.analysis import chunked_checklist, single_prompt
from src.analysis.baseline_common import ClauseVerdict
from src.analysis.llm_client import LLMCallResult
from src.pipeline import ANALYZERS, _load_analyzers, analyze_contract, group_clauses

ROOT = Path(__file__).resolve().parents[1]
DOC = json.loads(
    (ROOT / "data" / "final_test" / "processed" / "isyeri_kira_01.json").read_text(encoding="utf-8")
)
CLAUSES = group_clauses(DOC)  # 9 clauses, preamble left out


class MockClient:
    """Returns prepared answers in order; reruns the validator like the real client."""

    def __init__(self, answers):
        self.answers = list(answers)
        self.model_name = "mock-model"
        self.calls = 0

    def parse_structured(self, *, system_prompt, user_prompt, response_model, post_validator=None):
        retries = 0
        while True:
            self.calls += 1
            parsed = response_model.model_validate(self.answers.pop(0))
            error = post_validator(parsed) if post_validator else None
            if not error:
                return LLMCallResult(parsed=parsed, prompt_tokens=100, completion_tokens=20,
                                     retries=retries, model_name=self.model_name)
            retries += 1


def safe(clause_id=None):
    item = {"is_risky": False, "risk_categories": []}
    if clause_id:
        item["clause_id"] = clause_id
    return item


def risky(clause, category="unilateral_change", with_id=True):
    item = {
        "is_risky": True,
        "risk_categories": [category],
        "evidence_quote": clause["raw_text"].splitlines()[1][:40],
        "explanation_tr": "Tek taraflı değişiklik.",
        "safer_alternative_tr": "Değişiklik iki tarafın yazılı onayıyla yapılır.",
    }
    if with_id:
        item["clause_id"] = clause["clause_id"]
    return item


def test_clauses_loaded():
    assert len(CLAUSES) == 9


# --- Method A ---

def full_answer(risky_index=3):
    return {"clauses": [risky(c) if i == risky_index else safe(c["clause_id"])
                        for i, c in enumerate(CLAUSES)]}


def test_single_prompt_one_call_all_clauses():
    client = MockClient([full_answer()])
    verdicts, usage = single_prompt.analyze(CLAUSES, perspective="kiracı", client=client)
    assert client.calls == 1
    assert [v.clause_id for v in verdicts] == [c["clause_id"] for c in CLAUSES]
    assert [v.clause_id for v in verdicts if v.is_risky] == [CLAUSES[3]["clause_id"]]
    assert verdicts[3].risk_categories == ["unilateral_change"]
    assert (usage.prompt_tokens, usage.completion_tokens, usage.retries) == (100, 20, 0)


def test_single_prompt_retries_when_a_clause_is_missing():
    incomplete = full_answer()
    incomplete["clauses"].pop()
    client = MockClient([incomplete, full_answer()])
    verdicts, usage = single_prompt.analyze(CLAUSES, perspective="kiracı", client=client)
    assert len(verdicts) == 9 and usage.retries == 1


def test_single_prompt_rejects_unknown_id_and_bad_quote():
    validate = single_prompt.make_validator(CLAUSES)
    unknown = single_prompt.DocumentVerdicts.model_validate(full_answer())
    unknown.clauses[0].clause_id = "made-up"
    assert "Bilinmeyen" in validate(unknown)
    bad_quote = single_prompt.DocumentVerdicts.model_validate(full_answer())
    bad_quote.clauses[3].evidence_quote = "bu metin maddede yok"
    assert "birebir" in validate(bad_quote)


def test_single_prompt_prompt_contains_every_clause_id():
    prompt = single_prompt.build_user_prompt(CLAUSES, "kiracı")
    for c in CLAUSES:
        assert c["clause_id"] in prompt


# --- Method B ---

def test_chunked_checklist_one_call_per_clause():
    answers = [risky(c, with_id=False) if i == 3 else safe() for i, c in enumerate(CLAUSES)]
    client = MockClient(answers)
    verdicts, usage = chunked_checklist.analyze(
        CLAUSES, perspective="kiracı", document_context=DOC["normalized_text"], client=client)
    assert client.calls == 9
    assert [v.clause_id for v in verdicts if v.is_risky] == [CLAUSES[3]["clause_id"]]
    assert (usage.prompt_tokens, usage.completion_tokens) == (900, 180)


def test_chunked_checklist_retries_bad_quote():
    bad = risky(CLAUSES[0], with_id=False)
    bad["evidence_quote"] = "bu metin maddede yok"
    client = MockClient([bad, safe()])
    verdicts, usage = chunked_checklist.analyze(
        CLAUSES[:1], perspective="kiracı", document_context="", client=client)
    assert usage.retries == 1 and verdicts[0].is_risky is False


def test_checklist_lists_all_12_categories():
    assert chunked_checklist.format_checklist().count("Bu madde bunu içeriyor mu?") == 12


# --- Shared ---

def test_verdict_rules():
    with pytest.raises(ValidationError):
        ClauseVerdict(is_risky=True, risk_categories=[], evidence_quote="x")
    with pytest.raises(ValidationError):
        ClauseVerdict(is_risky=False, risk_categories=["unilateral_change"])
    with pytest.raises(ValidationError):
        ClauseVerdict(is_risky=True, risk_categories=["not_a_category"], evidence_quote="x")


def test_both_methods_registered_in_pipeline():
    _load_analyzers()
    assert "single_prompt" in ANALYZERS and "chunked_checklist" in ANALYZERS


def test_pipeline_end_to_end_with_mock(monkeypatch):
    monkeypatch.setattr(single_prompt, "StructuredLLMClient", lambda: MockClient([full_answer()]))
    path = ROOT / "data" / "final_test" / "contracts" / "isyeri_kira_01.txt"
    result = analyze_contract(path, method="single_prompt", perspective="kiracı")
    assert result.method == "single_prompt"
    assert len(result.clauses) == 9
    assert result.risky_clause_ids == [CLAUSES[3]["clause_id"]]
    assert result.warnings == []
