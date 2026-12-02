"""CUAD experiment: can the model find six risk-related clause types in real English contracts?

Owner: Evaluation & Testing.

    python -m src.eval.cuad_eval --pause 65

CUAD (Hendrycks et al., 2021) marks where expert lawyers found 41 clause categories; it has
no "risky / not risky" label. So this is a separate experiment from the Turkish risk test:
for each contract and each of six categories, the model says whether the clause is present
and quotes it. The answer is scored against CUAD's expert spans:
    presence: precision / recall / F1 over (contract, category) pairs
    evidence: share of correct "present" answers whose quote overlaps an expert span
One call per contract (the single-prompt approach, Method A's design).

Writes results/cuad/summary.csv, per_category.csv and predictions.jsonl.
The gold answers are read only for scoring; they never reach the prompt.
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
import time
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from src.analysis.llm_client import StructuredLLMClient, estimate_cost_usd  # noqa: E402
from src.eval.metrics import _counts, false_positive_rate, prf1  # noqa: E402

# Risk-related CUAD categories with at least 4 positive contracts in the 20-contract subset.
CATEGORIES = [
    "Anti-Assignment",
    "Cap On Liability",
    "Exclusivity",
    "Termination For Convenience",
    "Uncapped Liability",
    "Ip Ownership Assignment",
]
Category = Literal[
    "Anti-Assignment",
    "Cap On Liability",
    "Exclusivity",
    "Termination For Convenience",
    "Uncapped Liability",
    "Ip Ownership Assignment",
]


class CategoryAnswer(BaseModel):
    model_config = ConfigDict(extra="forbid")

    category: Category
    present: bool
    evidence_quote: str


class ContractAnswers(BaseModel):
    model_config = ConfigDict(extra="forbid")

    answers: list[CategoryAnswer]


SYSTEM_PROMPT = """You review commercial contracts for a contract-risk tool.

You will get the full text of one contract and a list of clause categories, each with a
definition. For EVERY category, decide whether the contract contains such a clause.

Rules:
1. Return exactly one answer per category, using the category name exactly as given.
2. present = true only if the contract text actually contains a clause of that category.
3. If present is true, evidence_quote must be a short passage (one sentence or less) copied
   VERBATIM from the contract that shows the clause. If present is false, evidence_quote is "".
4. Answer only in the requested JSON schema.
"""


def load_definitions(gold_rows: list[dict]) -> dict[str, str]:
    """Category definitions, taken from the CUAD question text (no answers)."""
    defs = {}
    for row in gold_rows:
        if row["category"] in CATEGORIES and row["category"] not in defs:
            defs[row["category"]] = row["question"].split("Details:", 1)[-1].strip()
    return defs


def build_user_prompt(contract_text: str, definitions: dict[str, str]) -> str:
    cats = "\n".join(f"- {c}: {definitions[c]}" for c in CATEGORIES)
    return f"Clause categories:\n{cats}\n\nContract:\n\"\"\"\n{contract_text}\n\"\"\""


def _norm(text: str) -> str:
    return " ".join(text.split())


def make_validator(contract_text: str):
    norm_contract = _norm(contract_text)

    def _validate(output: ContractAnswers) -> str | None:
        names = [a.category for a in output.answers]
        missing = [c for c in CATEGORIES if c not in names]
        if missing or len(names) != len(set(names)):
            return f"Return exactly one answer for each category. Missing or repeated: {missing or names}"
        for a in output.answers:
            if a.present and (not a.evidence_quote.strip() or _norm(a.evidence_quote) not in norm_contract):
                return (f"The evidence_quote for '{a.category}' was not found verbatim in the contract. "
                        "Copy it exactly from the contract text.")
        return None

    return _validate


def quote_overlaps(quote: str, text: str, spans: list[dict]) -> bool:
    """True if the quote's position in the contract overlaps one of the expert spans."""
    start = text.find(quote.strip())
    if start == -1:
        return False
    end = start + len(quote.strip())
    return any(start < s["end"] and s["start"] < end for s in spans)


def load_data(cuad_dir: Path):
    contracts = [json.loads(l) for l in open(cuad_dir / "inputs.jsonl", encoding="utf-8")]
    gold_rows = [json.loads(l) for l in open(cuad_dir / "gold_qa.jsonl", encoding="utf-8")]
    gold: dict[str, set] = {c["document_id"]: set() for c in contracts}
    spans: dict[tuple, list] = {}
    for row in gold_rows:
        if row["category"] in CATEGORIES and not row["is_impossible"]:
            gold[row["document_id"]].add(row["category"])
            spans.setdefault((row["document_id"], row["category"]), []).extend(row["answers"])
    return contracts, gold, spans, load_definitions(gold_rows)


def run(contracts, gold, spans, definitions, client, pause=0.0, log=print):
    pred: dict[str, set] = {}
    rows, failed = [], []
    latency = prompt_tokens = completion_tokens = cost = retries = 0.0
    for contract in contracts:
        if pause:
            time.sleep(pause)  # free-tier rate limit; not counted in latency
        doc, text = contract["document_id"], contract["raw_text"]
        try:
            start = time.perf_counter()
            call = client.parse_structured(
                system_prompt=SYSTEM_PROMPT,
                user_prompt=build_user_prompt(text, definitions),
                response_model=ContractAnswers,
                post_validator=make_validator(text),
            )
            seconds = time.perf_counter() - start
        except Exception as exc:  # one failed contract must not stop the run
            failed.append(doc)
            log(f"  {contract['source_title'][:50]}: FAILED ({exc})")
            continue
        answers = {a.category: a for a in call.parsed.answers}
        pred[doc] = {c for c, a in answers.items() if a.present}
        latency += seconds
        prompt_tokens += call.prompt_tokens
        completion_tokens += call.completion_tokens
        retries += call.retries
        cost += estimate_cost_usd(client.model_name, call.prompt_tokens, call.completion_tokens)
        for c in CATEGORIES:
            a = answers[c]
            expected = c in gold[doc]
            rows.append({
                "document_id": doc,
                "source_title": contract["source_title"],
                "split": contract["split"],
                "category": c,
                "gold_present": expected,
                "pred_present": a.present,
                "correct": a.present == expected,
                "evidence_quote": a.evidence_quote,
                "evidence_overlaps_expert_span": (
                    quote_overlaps(a.evidence_quote, text, spans.get((doc, c), []))
                    if a.present and expected else None),
            })
        log(f"  {contract['source_title'][:50]}: ok ({seconds:.1f} s)")
    return pred, rows, failed, dict(latency=latency, prompt_tokens=prompt_tokens,
                                    completion_tokens=completion_tokens, cost=cost, retries=retries)


def summarize(pred, gold, rows, failed, totals, model_name):
    ok_gold = {d: gold[d] for d in pred}
    ok_all = {d: set(CATEGORIES) for d in pred}
    tp, fp, fn, tn = _counts(pred, ok_gold, ok_all)
    p, r, f1 = prf1(pred, ok_gold)
    hits = [x["evidence_overlaps_expert_span"] for x in rows if x["evidence_overlaps_expert_span"] is not None]
    n = len(pred)
    summary = {
        "model": model_name,
        "contracts_ok": n, "contracts_failed": len(failed),
        "precision": round(p, 3), "recall": round(r, 3), "f1": round(f1, 3),
        "false_positive_rate": round(false_positive_rate(pred, ok_gold, ok_all), 3),
        "tp": tp, "fp": fp, "fn": fn, "tn": tn,
        "evidence_overlap_rate": round(sum(hits) / len(hits), 3) if hits else 0.0,
        "avg_latency_s": round(totals["latency"] / n, 2) if n else 0.0,
        "avg_prompt_tokens": round(totals["prompt_tokens"] / n) if n else 0,
        "avg_completion_tokens": round(totals["completion_tokens"] / n) if n else 0,
        "avg_cost_usd": round(totals["cost"] / n, 6) if n else 0.0,
        "total_retries": int(totals["retries"]),
        "failed": ";".join(failed),
    }
    per_category = []
    for c in CATEGORIES:
        cp = {d: {c} & s for d, s in pred.items()}
        cg = {d: {c} & ok_gold[d] for d in pred}
        ctp, cfp, cfn, _ = _counts(cp, cg, {d: {c} for d in pred})
        cpr, crec, cf1 = prf1(cp, cg)
        per_category.append({"category": c, "gold_positive_contracts": ctp + cfn, "tp": ctp, "fp": cfp,
                             "fn": cfn, "precision": round(cpr, 3), "recall": round(crec, 3), "f1": round(cf1, 3)})
    return summary, per_category


def write_csv(path: Path, rows: list[dict]):
    with open(path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)


def main(argv=None, client=None):
    parser = argparse.ArgumentParser(description="CUAD clause-presence experiment.")
    parser.add_argument("--cuad-dir", default="data/cuad")
    parser.add_argument("--out", default="results/cuad")
    parser.add_argument("--pause", type=float, default=0.0,
                        help="seconds to wait before each contract (free tier: 65); not counted in latency")
    parser.add_argument("--limit", type=int, default=None, help="only the first N contracts (quick check)")
    args = parser.parse_args(argv)

    contracts, gold, spans, definitions = load_data(ROOT / args.cuad_dir)
    if args.limit:
        contracts = contracts[: args.limit]
        gold = {c["document_id"]: gold[c["document_id"]] for c in contracts}
    client = client or StructuredLLMClient()
    out = ROOT / args.out
    out.mkdir(parents=True, exist_ok=True)
    print(f"{len(contracts)} contracts x {len(CATEGORIES)} categories; "
          f"{sum(map(len, gold.values()))} present in CUAD; model {client.model_name}")

    pred, rows, failed, totals = run(contracts, gold, spans, definitions, client, pause=args.pause)
    summary, per_category = summarize(pred, gold, rows, failed, totals, client.model_name)

    write_csv(out / "summary.csv", [summary])
    write_csv(out / "per_category.csv", per_category)
    with open(out / "predictions.jsonl", "w", encoding="utf-8") as f:
        for row in rows:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")

    s = summary
    print(f"\nP {s['precision']}  R {s['recall']}  F1 {s['f1']}  FPR {s['false_positive_rate']}  "
          f"evidence overlap {s['evidence_overlap_rate']}  latency {s['avg_latency_s']} s  "
          f"tokens {s['avg_prompt_tokens']}/{s['avg_completion_tokens']}  cost ${s['avg_cost_usd']}  "
          f"failed {s['contracts_failed']}")
    for c in per_category:
        print(f"  {c['category']:<28} positives {c['gold_positive_contracts']:<3} "
              f"P {c['precision']:<6} R {c['recall']:<6} F1 {c['f1']}")
    print(f"\nWrote {out}")
    return summary, per_category


if __name__ == "__main__":
    main()
