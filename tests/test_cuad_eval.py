"""Tests for the CUAD experiment. No API call: a mock client answers from the CUAD gold spans."""

from __future__ import annotations

import csv
import json
from pathlib import Path

from src.analysis.llm_client import LLMCallResult
from src.eval import cuad_eval

ROOT = Path(__file__).resolve().parents[1]
CONTRACTS, GOLD, SPANS, DEFS = cuad_eval.load_data(ROOT / "data" / "cuad")
TEXT = {c["document_id"]: c["raw_text"] for c in CONTRACTS}


class GoldClient:
    """Answers each contract like the CUAD experts (or wrongly, if told to)."""

    model_name = "gemini-3.5-flash-lite"

    def __init__(self, flip_first=False):
        self.flip_first = flip_first
        self.calls = 0

    def parse_structured(self, *, system_prompt, user_prompt, response_model, post_validator=None):
        doc = next(d for d, t in TEXT.items() if t in user_prompt)
        answers = []
        for c in cuad_eval.CATEGORIES:
            spans = SPANS.get((doc, c), [])
            present = bool(spans)
            if self.flip_first and self.calls == 0 and c == "Anti-Assignment":
                present = not present
            quote = spans[0]["text"] if spans and present else ""
            if present and not quote:  # flipped to present without an expert span
                quote = TEXT[doc][:30]
            answers.append({"category": c, "present": present, "evidence_quote": quote})
        self.calls += 1
        parsed = response_model.model_validate({"answers": answers})
        assert post_validator(parsed) is None
        return LLMCallResult(parsed=parsed, prompt_tokens=10_000, completion_tokens=200,
                             model_name=self.model_name)


def test_data_loaded():
    assert len(CONTRACTS) == 20
    assert set(DEFS) == set(cuad_eval.CATEGORIES)
    assert sum(len(v) for v in GOLD.values()) == 16 + 11 + 8 + 6 + 4 + 4


def test_prompt_has_definitions_but_no_answers():
    prompt = cuad_eval.build_user_prompt(CONTRACTS[0]["raw_text"], DEFS)
    for c in cuad_eval.CATEGORIES:
        assert c in prompt
    assert "is_impossible" not in prompt and "answers" not in prompt


def test_perfect_answers_score_one(tmp_path):
    summary, per_cat = cuad_eval.main(["--out", str(tmp_path)], client=GoldClient())
    assert (summary["precision"], summary["recall"], summary["f1"]) == (1.0, 1.0, 1.0)
    assert summary["tp"] == 49 and summary["tn"] == 120 - 49
    assert summary["evidence_overlap_rate"] == 1.0
    # 10,000 in x $0.30/1M + 200 out x $2.50/1M = 0.0035
    assert summary["avg_cost_usd"] == 0.0035
    assert all(c["f1"] == 1.0 for c in per_cat)
    with open(tmp_path / "predictions.jsonl", encoding="utf-8") as f:
        assert len(f.readlines()) == 120
    with open(tmp_path / "per_category.csv", encoding="utf-8") as f:
        assert len(list(csv.DictReader(f))) == 6


def test_one_wrong_answer_is_counted(tmp_path):
    summary, per_cat = cuad_eval.main(["--out", str(tmp_path), "--limit", "1"], client=GoldClient(flip_first=True))
    wrong = summary["fp"] + summary["fn"]
    assert wrong == 1
    anti = next(c for c in per_cat if c["category"] == "Anti-Assignment")
    assert anti["fp"] + anti["fn"] == 1


def test_validator_rejects_missing_category_and_invented_quote():
    validate = cuad_eval.make_validator("The Licensee may not assign this Agreement.")
    missing = cuad_eval.ContractAnswers(answers=[
        {"category": "Anti-Assignment", "present": True, "evidence_quote": "may not assign"}])
    assert "Missing" in validate(missing)
    full = [{"category": c, "present": False, "evidence_quote": ""} for c in cuad_eval.CATEGORIES]
    full[0] = {"category": "Anti-Assignment", "present": True, "evidence_quote": "cannot be transferred"}
    assert "verbatim" in validate(cuad_eval.ContractAnswers(answers=full))
    full[0]["evidence_quote"] = "may not   assign"  # extra spaces are tolerated
    assert validate(cuad_eval.ContractAnswers(answers=full)) is None


def test_quote_overlap():
    text = "abc The Licensee may not assign this Agreement. xyz"
    span = [{"start": 4, "end": 47}]
    assert cuad_eval.quote_overlaps("may not assign", text, span)
    assert not cuad_eval.quote_overlaps("xyz", text, span)
