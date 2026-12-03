"""Tests for the evaluation runner. No API call: analyze_contract is replaced by a fake."""

from __future__ import annotations

import csv
import json
from pathlib import Path

import pytest

from data import process_document
from src.eval import run_eval
from src.eval.metrics import load_gold
from src.pipeline import group_clauses
from src.schemas import AnalysisResult, ClauseRisk, Usage

ROOT = Path(__file__).resolve().parents[1]
LABELS = ROOT / "data" / "labels" / "final_test_labels.jsonl"
GOLD, _ = load_gold(LABELS, split="final_test")


def make_fake(mode, fail_on=None):
    """mode 'perfect' answers like the labels; 'all' flags every clause."""

    def fake(path, *, method, perspective):
        if fail_on and Path(path).stem == fail_on:
            raise RuntimeError("429 rate limit")
        doc = process_document(path, language="tr")
        ids = [c["clause_id"] for c in group_clauses(doc)]
        risky = GOLD[doc["document_id"]] if mode == "perfect" else set(ids)
        return AnalysisResult(
            document_id=doc["document_id"], source_name=Path(path).name, method=method,
            perspective=perspective,
            clauses=[ClauseRisk(clause_id=i, is_risky=i in risky,
                                risk_categories=["unilateral_change"] if i in risky else [],
                                evidence_quote="x" if i in risky else "") for i in ids],
            usage=Usage(latency_seconds=2.0, prompt_tokens=1000, completion_tokens=500,
                        usd_cost=0.0, model_name="gemini-3.5-flash-lite"),
        )

    return fake


def read_outputs(out):
    with open(out / "summary.csv", encoding="utf-8") as f:
        summary = list(csv.DictReader(f))
    with open(out / "predictions.jsonl", encoding="utf-8") as f:
        preds = [json.loads(line) for line in f]
    return summary, preds


def test_perfect_method_scores_one(tmp_path, monkeypatch):
    monkeypatch.setattr(run_eval, "analyze_contract", make_fake("perfect"))
    run_eval.main(["--method", "single_prompt", "--out", str(tmp_path)])
    summary, preds = read_outputs(tmp_path)
    row = summary[0]
    assert (row["precision"], row["recall"], row["f1"], row["false_positive_rate"]) == ("1.0", "1.0", "1.0", "0.0")
    assert (row["tp"], row["fp"], row["fn"], row["tn"]) == ("19", "0", "0", "37")
    assert row["contracts_ok"] == "6" and row["contracts_failed"] == "0"
    assert float(row["avg_latency_s"]) == 2.0
    # usd_cost reported as 0 (as Method C does), but cost comes from tokens x price table:
    # 1000 x $0.30/1M + 500 x $2.50/1M = 0.00155 per contract
    assert float(row["avg_cost_usd"]) == pytest.approx(0.00155)
    assert len(preds) == 56 and all(p["correct"] for p in preds)


def test_flag_everything_method(tmp_path, monkeypatch):
    monkeypatch.setattr(run_eval, "analyze_contract", make_fake("all"))
    run_eval.main(["--method", "chunked_checklist", "--out", str(tmp_path)])
    row = read_outputs(tmp_path)[0][0]
    assert float(row["recall"]) == 1.0
    assert float(row["precision"]) == pytest.approx(19 / 56, abs=0.001)
    assert float(row["false_positive_rate"]) == 1.0


def test_failed_contract_is_reported_not_hidden(tmp_path, monkeypatch):
    monkeypatch.setattr(run_eval, "analyze_contract", make_fake("perfect", fail_on="arac_kiralama_01"))
    run_eval.main(["--method", "single_prompt", "--out", str(tmp_path)])
    summary, preds = read_outputs(tmp_path)
    assert summary[0]["contracts_ok"] == "5"
    assert summary[0]["contracts_failed"] == "1"
    assert summary[0]["failed"] == "arac_kiralama_01"
    assert not any(p["dataset_id"] == "arac_kiralama_01" for p in preds)


def test_all_methods_one_row_each(tmp_path, monkeypatch):
    monkeypatch.setattr(run_eval, "analyze_contract", make_fake("perfect"))
    summaries = run_eval.main(["--method", "all", "--out", str(tmp_path)])
    assert [s["method"] for s in summaries] == run_eval.METHODS


def test_pause_waits_before_each_contract_and_not_in_latency(tmp_path, monkeypatch):
    waits = []
    monkeypatch.setattr(run_eval.time, "sleep", lambda s: waits.append(s))
    monkeypatch.setattr(run_eval, "analyze_contract", make_fake("perfect"))
    summaries = run_eval.main(["--method", "single_prompt", "--out", str(tmp_path), "--pause", "65"])
    assert waits == [65.0] * 6
    assert summaries[0]["avg_latency_s"] == 2.0


def test_price_table_has_paid_gemini_rate():
    from src.analysis.llm_client import estimate_cost_usd
    # 4386 input + 2264 output tokens (Method A on isyeri_kira_01) at $0.30 / $2.50 per 1M
    assert estimate_cost_usd("gemini-3.5-flash-lite", 4386, 2264) == pytest.approx(0.006976, abs=1e-6)
