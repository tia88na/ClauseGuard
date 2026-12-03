"""Evaluation runner: runs the analysis methods on a labelled test set and scores them.

Owner: Evaluation & Testing.

    python -m src.eval.run_eval --method all

For every method and every contract it calls src.pipeline.analyze_contract, compares the
risky clauses with the gold labels, and writes:
    results/summary.csv        one row per method (the results table of the report)
    results/predictions.jsonl  one row per clause and method (for error analysis)

Labels are read only here, after the model has answered; they never reach a prompt.
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from src.eval.metrics import _counts, false_positive_rate, load_gold, prf1  # noqa: E402
from src.analysis.llm_client import estimate_cost_usd  # noqa: E402
from src.pipeline import analyze_contract  # noqa: E402

METHODS = ["single_prompt", "chunked_checklist", "extractor_critic"]


def load_documents(labels_path: Path, split: str | None) -> list[dict]:
    """One entry per labelled contract: dataset_id, document_id, perspective."""
    docs: dict[str, dict] = {}
    with open(labels_path, encoding="utf-8") as f:
        for line in f:
            row = json.loads(line)
            if split is not None and row["split"] != split:
                continue
            docs.setdefault(row["document_id"], {
                "dataset_id": row["dataset_id"],
                "document_id": row["document_id"],
                "perspective": row["perspective"],
            })
    return list(docs.values())


def run_method(method, documents, gold, all_clauses, contracts_dir, pause=0.0, log=print):
    """Run one method on every contract. Returns (summary row, prediction rows)."""
    pred: dict[str, set] = {}
    rows: list[dict] = []
    failed: list[str] = []
    latency = prompt_tokens = completion_tokens = retries = cost = 0.0
    warnings = 0

    for doc in documents:
        if pause:
            # Free-tier rate limit: start each contract in a fresh minute.
            # The wait happens before analyze_contract, so it is not in the latency.
            time.sleep(pause)
        path = contracts_dir / f"{doc['dataset_id']}.txt"
        try:
            result = analyze_contract(path, method=method, perspective=doc["perspective"])
            if result.document_id != doc["document_id"]:
                raise ValueError("document_id differs from the labels; the contract file changed.")
        except Exception as exc:  # one failed contract must not stop the whole run
            failed.append(doc["dataset_id"])
            log(f"  {method} / {doc['dataset_id']}: FAILED ({exc})")
            continue

        verdicts = {c.clause_id: c for c in result.clauses}
        pred[doc["document_id"]] = {cid for cid, c in verdicts.items() if c.is_risky}
        latency += result.usage.latency_seconds
        prompt_tokens += result.usage.prompt_tokens
        completion_tokens += result.usage.completion_tokens
        retries += result.usage.retries
        # Measured tokens x the one price table in llm_client.py, the same rule for every method.
        cost += estimate_cost_usd(result.usage.model_name, result.usage.prompt_tokens,
                                  result.usage.completion_tokens)
        warnings += len(result.warnings)

        for clause_id in sorted(all_clauses[doc["document_id"]]):
            v = verdicts.get(clause_id)
            predicted = bool(v and v.is_risky)
            expected = clause_id in gold[doc["document_id"]]
            rows.append({
                "method": method,
                "dataset_id": doc["dataset_id"],
                "clause_id": clause_id,
                "gold_is_risky": expected,
                "pred_is_risky": predicted,
                "correct": predicted == expected,
                "has_verdict": v is not None,
                "pred_categories": v.risk_categories if v else [],
                "evidence_quote": v.evidence_quote if v else "",
            })
        log(f"  {method} / {doc['dataset_id']}: ok ({result.usage.latency_seconds:.1f} s)")

    # Score only the contracts that ran; failed ones are reported, not hidden.
    ok_gold = {d: gold[d] for d in pred}
    ok_all = {d: all_clauses[d] for d in pred}
    tp, fp, fn, tn = _counts(pred, ok_gold, ok_all)
    precision, recall, f1 = prf1(pred, ok_gold)
    n = len(pred)
    summary = {
        "method": method,
        "contracts_ok": n,
        "contracts_failed": len(failed),
        "precision": round(precision, 3),
        "recall": round(recall, 3),
        "f1": round(f1, 3),
        "false_positive_rate": round(false_positive_rate(pred, ok_gold, ok_all), 3),
        "tp": tp, "fp": fp, "fn": fn, "tn": tn,
        "avg_latency_s": round(latency / n, 2) if n else 0.0,
        "avg_prompt_tokens": round(prompt_tokens / n) if n else 0,
        "avg_completion_tokens": round(completion_tokens / n) if n else 0,
        "avg_cost_usd": round(cost / n, 6) if n else 0.0,
        "total_retries": int(retries),
        "pipeline_warnings": warnings,
        "failed": ";".join(failed),
    }
    return summary, rows


def main(argv=None):
    parser = argparse.ArgumentParser(description="Score ClauseGuard methods on a labelled test set.")
    parser.add_argument("--method", default="all", choices=METHODS + ["all"])
    parser.add_argument("--labels", default="data/labels/final_test_labels.jsonl")
    parser.add_argument("--split", default="final_test", help="label split to use; 'none' for all rows")
    parser.add_argument("--contracts-dir", default="data/final_test/contracts")
    parser.add_argument("--out", default="results")
    parser.add_argument("--pause", type=float, default=0.0,
                        help="seconds to wait before each contract (free tier: 65); not counted in latency")
    args = parser.parse_args(argv)

    split = None if args.split == "none" else args.split
    labels = ROOT / args.labels
    contracts_dir = ROOT / args.contracts_dir
    out = ROOT / args.out
    out.mkdir(parents=True, exist_ok=True)

    documents = load_documents(labels, split)
    gold, all_clauses = load_gold(labels, split=split)
    methods = METHODS if args.method == "all" else [args.method]
    print(f"{len(documents)} contracts, {sum(map(len, all_clauses.values()))} clauses, "
          f"{sum(map(len, gold.values()))} risky; methods: {', '.join(methods)}")

    summaries, predictions = [], []
    for method in methods:
        summary, rows = run_method(method, documents, gold, all_clauses, contracts_dir,
                                   pause=args.pause)
        summaries.append(summary)
        predictions.extend(rows)

    with open(out / "summary.csv", "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(summaries[0]))
        writer.writeheader()
        writer.writerows(summaries)
    with open(out / "predictions.jsonl", "w", encoding="utf-8") as f:
        for row in predictions:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")

    print("\nmethod              P      R      F1     FPR    latency_s  tokens_in  tokens_out  cost_usd  failed")
    for s in summaries:
        print(f"{s['method']:<19} {s['precision']:<6} {s['recall']:<6} {s['f1']:<6} "
              f"{s['false_positive_rate']:<6} {s['avg_latency_s']:<10} {s['avg_prompt_tokens']:<10} "
              f"{s['avg_completion_tokens']:<11} {s['avg_cost_usd']:<9} {s['contracts_failed']}")
    print(f"\nWrote {out / 'summary.csv'} and {out / 'predictions.jsonl'}")
    return summaries


if __name__ == "__main__":
    main()
