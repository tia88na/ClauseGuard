import pytest

from src.eval.metrics import prf1, false_positive_rate, cost_usd, evaluate

# Toy data: 2 contracts.
# c1: clauses 1-5, risky = {1, 2}; prediction = {1, 3}   -> TP=1 FP=1 FN=1 TN=2
# c2: clauses 1-4, risky = {4};    prediction = {4}      -> TP=1 FP=0 FN=0 TN=3
# Total: TP=2 FP=1 FN=1 TN=5
GOLD = {"c1": {1, 2}, "c2": {4}}
ALL = {"c1": {1, 2, 3, 4, 5}, "c2": {1, 2, 3, 4}}
PRED = {"c1": {1, 3}, "c2": {4}}


def test_prf1_toy():
    p, r, f1 = prf1(PRED, GOLD)
    assert p == pytest.approx(2 / 3)
    assert r == pytest.approx(2 / 3)
    assert f1 == pytest.approx(2 / 3)


def test_perfect_prediction():
    assert prf1(GOLD, GOLD) == (1.0, 1.0, 1.0)
    assert false_positive_rate(GOLD, GOLD, ALL) == 0.0


def test_no_predictions_does_not_crash():
    empty = {"c1": set(), "c2": set()}
    assert prf1(empty, GOLD) == (0.0, 0.0, 0.0)
    assert false_positive_rate(empty, GOLD, ALL) == 0.0


def test_missing_contract_counts_as_no_prediction():
    p, r, _ = prf1({"c2": {4}}, GOLD)
    assert p == 1.0
    assert r == pytest.approx(1 / 3)


def test_fpr_toy():
    assert false_positive_rate(PRED, GOLD, ALL) == pytest.approx(1 / 6)


def test_cost():
    # 1000 input tokens at $2/1M + 500 output tokens at $8/1M = 0.002 + 0.004
    assert cost_usd(1000, 500, 2.0, 8.0) == pytest.approx(0.006)


def test_evaluate_with_fake_method():
    contracts = {"c1": "text1", "c2": "text2"}

    def fake_method(contract):
        ids = {"text1": {1, 3}, "text2": {4}}[contract]
        return ids, 1000, 500

    res = evaluate(fake_method, contracts, GOLD, ALL, price_in=2.0, price_out=8.0)
    assert res["precision"] == pytest.approx(2 / 3)
    assert res["recall"] == pytest.approx(2 / 3)
    assert res["f1"] == pytest.approx(2 / 3)
    assert res["fpr"] == pytest.approx(1 / 6)
    assert res["cost_usd"] == pytest.approx(0.006)
    assert res["latency_s"] >= 0.0


# --- Real label file (final test set) ---
from pathlib import Path

from src.eval.metrics import load_gold

LABELS = Path(__file__).resolve().parent.parent / "data" / "labels" / "final_test_labels.jsonl"


def test_load_final_test_labels():
    gold, all_clauses = load_gold(LABELS, split="final_test")
    assert len(gold) == 6
    assert sum(len(v) for v in all_clauses.values()) == 56
    assert sum(len(v) for v in gold.values()) == 19
    for doc in gold:
        assert gold[doc] <= all_clauses[doc]


def test_split_filter():
    gold, _ = load_gold(LABELS, split="dev")
    assert gold == {}


def test_sanity_baselines_on_final_test():
    gold, all_clauses = load_gold(LABELS)
    # Perfect predictor
    assert prf1(gold, gold) == (1.0, 1.0, 1.0)
    # "Flag everything" predictor: recall 1, precision = 19/56, FPR 1
    p, r, _ = prf1(all_clauses, gold)
    assert r == 1.0
    assert p == pytest.approx(19 / 56)
    assert false_positive_rate(all_clauses, gold, all_clauses) == 1.0
