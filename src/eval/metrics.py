"""ClauseGuard evaluation: clause-level Precision / Recall / F1, false positive rate,
latency and cost per contract.

Data format (one entry per contract):
    gold        = {contract_id: set of risky clause ids}
    all_clauses = {contract_id: set of all clause ids}
    pred        = {contract_id: set of clause ids the method flagged as risky}
"""
import json
import time


def load_gold(labels_path, split=None):
    """Read a labels .jsonl file (Cihan's schema) into (gold, all_clauses).

    Keys are document_id. Only labelled clauses count; the unlabelled preamble is left out.
    If split is given (e.g. "final_test", "dev"), only that split is loaded.
    """
    gold, all_clauses = {}, {}
    with open(labels_path, encoding="utf-8") as f:
        for line in f:
            row = json.loads(line)
            if split is not None and row["split"] != split:
                continue
            doc = row["document_id"]
            all_clauses.setdefault(doc, set()).add(row["clause_id"])
            gold.setdefault(doc, set())
            if row["is_risky"]:
                gold[doc].add(row["clause_id"])
    return gold, all_clauses


def _counts(pred, gold, all_clauses=None):
    """Sum TP, FP, FN (and TN if all_clauses is given) over all contracts."""
    tp = fp = fn = tn = 0
    for cid, gold_ids in gold.items():
        pred_ids = pred.get(cid, set())
        tp += len(pred_ids & gold_ids)
        fp += len(pred_ids - gold_ids)
        fn += len(gold_ids - pred_ids)
        if all_clauses is not None:
            tn += len(all_clauses[cid] - pred_ids - gold_ids)
    return tp, fp, fn, tn


def prf1(pred, gold):
    """Micro-averaged Precision, Recall, F1 over all contracts."""
    tp, fp, fn, _ = _counts(pred, gold)
    precision = tp / (tp + fp) if tp + fp else 0.0
    recall = tp / (tp + fn) if tp + fn else 0.0
    f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
    return precision, recall, f1


def false_positive_rate(pred, gold, all_clauses):
    """Share of safe clauses wrongly flagged as risky: FP / (FP + TN)."""
    _, fp, _, tn = _counts(pred, gold, all_clauses)
    return fp / (fp + tn) if fp + tn else 0.0


def cost_usd(input_tokens, output_tokens, price_in, price_out):
    """Cost in USD. Prices are given per 1M tokens."""
    return (input_tokens * price_in + output_tokens * price_out) / 1_000_000


def evaluate(method_fn, contracts, gold, all_clauses, price_in, price_out):
    """Run one method on every contract and return its metrics.

    contracts: {contract_id: contract input (whatever the method expects)}
    method_fn(contract) must return (set of risky clause ids, input_tokens, output_tokens).
    """
    pred = {}
    total_time = total_cost = 0.0
    for cid, contract in contracts.items():
        start = time.perf_counter()
        risky_ids, in_tok, out_tok = method_fn(contract)
        total_time += time.perf_counter() - start
        total_cost += cost_usd(in_tok, out_tok, price_in, price_out)
        pred[cid] = set(risky_ids)

    n = len(contracts)
    precision, recall, f1 = prf1(pred, gold)
    return {
        "precision": precision,
        "recall": recall,
        "f1": f1,
        "fpr": false_positive_rate(pred, gold, all_clauses),
        "latency_s": total_time / n if n else 0.0,
        "cost_usd": total_cost / n if n else 0.0,
    }
