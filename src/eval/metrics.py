"""Evaluation metrics (R6) and user-value / cost ROI calculations (R7).

Scores predictions against gold labels (e.g. data/labels/demo_risk_draft.jsonl:
6 contracts, 48 clauses, 18 planted risks) without ever placing labels in prompts.
"""

from __future__ import annotations

import json
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any

from src.analysis.llm_client import estimate_cost_usd, get_model_pricing
from src.analysis.schemas import DocumentAnalysisResult


@dataclass
class GoldClauseLabel:
    dataset_id: str
    document_id: str
    clause_id: str
    clause_number: int
    perspective: str
    is_risky: bool
    risk_categories: list[str]


@dataclass
class RoiBreakdown:
    """Transparent R7 quantitative user-value & cost calculation."""

    manual_review_minutes_per_contract: float
    manual_review_seconds_per_contract: float
    avg_system_seconds_per_contract: float
    time_saved_seconds_per_contract: float
    time_saved_minutes_per_contract: float
    speedup_factor: float
    hourly_reviewer_rate_usd: float
    manual_cost_per_contract_usd: float
    avg_prompt_tokens_per_contract: float
    avg_completion_tokens_per_contract: float
    input_rate_per_1m_usd: float
    output_rate_per_1m_usd: float
    api_cost_per_contract_usd: float
    api_cost_per_1000_contracts_usd: float
    net_savings_per_contract_usd: float
    cost_formula: str
    time_formula: str


@dataclass
class MethodEvalSummary:
    """Aggregated R6 + R7 metrics for one analysis method across evaluated contracts."""

    method: str
    model_name: str
    documents_evaluated: int
    total_clauses: int
    gold_risky_clauses: int
    predicted_risky_clauses: int
    tp: int
    fp: int
    fn: int
    tn: int
    precision: float
    recall: float
    f1: float
    category_match_rate: float
    quote_grounding_rate: float
    total_llm_calls: int
    extractor_calls: int
    critic_calls: int
    false_positives_filtered: int
    total_retries: int
    total_prompt_tokens: int
    total_completion_tokens: int
    total_tokens: int
    total_latency_ms: float
    avg_latency_ms_per_contract: float
    total_cost_usd: float
    avg_cost_usd_per_contract: float
    roi: RoiBreakdown

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def load_gold_labels(labels_path: Path) -> dict[str, GoldClauseLabel]:
    """Load JSONL gold labels keyed by clause_id."""
    labels: dict[str, GoldClauseLabel] = {}
    for line in labels_path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line:
            continue
        row = json.loads(line)
        item = GoldClauseLabel(
            dataset_id=row["dataset_id"],
            document_id=row["document_id"],
            clause_id=row["clause_id"],
            clause_number=int(row["clause_number"]),
            perspective=row["perspective"],
            is_risky=bool(row["is_risky"]),
            risk_categories=list(row.get("risk_categories", [])),
        )
        labels[item.clause_id] = item
    return labels


def compute_roi_breakdown(
    *,
    model_name: str,
    documents_evaluated: int,
    total_prompt_tokens: int,
    total_completion_tokens: int,
    total_latency_ms: float,
    manual_review_minutes: float = 15.0,
    hourly_reviewer_rate_usd: float = 25.0,
) -> RoiBreakdown:
    """Compute explicit, formula-backed R7 time savings and paid-tier API cost."""
    n_docs = max(documents_evaluated, 1)
    input_rate, output_rate = get_model_pricing(model_name)

    avg_prompt = total_prompt_tokens / n_docs
    avg_completion = total_completion_tokens / n_docs
    avg_sys_sec = (total_latency_ms / n_docs) / 1000.0

    manual_sec = manual_review_minutes * 60.0
    time_saved_sec = max(0.0, manual_sec - avg_sys_sec)
    time_saved_min = time_saved_sec / 60.0
    speedup = round(manual_sec / avg_sys_sec, 2) if avg_sys_sec > 0 else 0.0

    api_cost_per_contract = estimate_cost_usd(
        model_name, round(avg_prompt), round(avg_completion)
    )
    api_cost_per_1000 = round(api_cost_per_contract * 1000.0, 4)

    manual_cost_per_contract = round(
        (manual_review_minutes / 60.0) * hourly_reviewer_rate_usd, 4
    )
    net_savings = round(manual_cost_per_contract - api_cost_per_contract, 4)

    cost_formula = (
        f"({avg_prompt:.0f} / 1,000,000 * ${input_rate:.3f}) + "
        f"({avg_completion:.0f} / 1,000,000 * ${output_rate:.3f}) = "
        f"${api_cost_per_contract:.6f} / sözleşme (${api_cost_per_1000:.4f} / 1,000 sözleşme)"
    )
    time_formula = (
        f"{manual_review_minutes:.1f} dk ({manual_sec:.0f} sn) manuel - "
        f"{avg_sys_sec:.2f} sn sistem = {time_saved_min:.2f} dk tasarruf ({speedup:.1f}x hızlanma)"
    )

    return RoiBreakdown(
        manual_review_minutes_per_contract=manual_review_minutes,
        manual_review_seconds_per_contract=round(manual_sec, 2),
        avg_system_seconds_per_contract=round(avg_sys_sec, 2),
        time_saved_seconds_per_contract=round(time_saved_sec, 2),
        time_saved_minutes_per_contract=round(time_saved_min, 2),
        speedup_factor=speedup,
        hourly_reviewer_rate_usd=hourly_reviewer_rate_usd,
        manual_cost_per_contract_usd=manual_cost_per_contract,
        avg_prompt_tokens_per_contract=round(avg_prompt, 1),
        avg_completion_tokens_per_contract=round(avg_completion, 1),
        input_rate_per_1m_usd=input_rate,
        output_rate_per_1m_usd=output_rate,
        api_cost_per_contract_usd=api_cost_per_contract,
        api_cost_per_1000_contracts_usd=api_cost_per_1000,
        net_savings_per_contract_usd=net_savings,
        cost_formula=cost_formula,
        time_formula=time_formula,
    )


def compute_method_summary(
    *,
    method: str,
    results: list[DocumentAnalysisResult],
    gold_labels: dict[str, GoldClauseLabel],
    manual_review_minutes: float = 15.0,
    hourly_reviewer_rate_usd: float = 25.0,
) -> MethodEvalSummary:
    """Compute binary Precision/Recall/F1, category match, grounding, and R7 ROI."""
    tp = fp = fn = tn = 0
    category_hits = 0
    grounded_predictions = 0
    predicted_risky = 0
    gold_risky = 0
    total_clauses = 0

    total_prompt = 0
    total_completion = 0
    total_latency_ms = 0.0
    extractor_calls = 0
    critic_calls = 0
    fp_filtered = 0
    total_retries = 0
    model_name = results[0].model_name if results else "unknown"

    for doc_res in results:
        total_prompt += doc_res.metrics.prompt_tokens
        total_completion += doc_res.metrics.completion_tokens
        total_latency_ms += doc_res.metrics.latency_ms
        extractor_calls += doc_res.metrics.extractor_calls
        critic_calls += doc_res.metrics.critic_calls
        fp_filtered += doc_res.metrics.false_positives_filtered
        total_retries += doc_res.metrics.retry_count

        for clause in doc_res.clauses:
            gold = gold_labels.get(clause.clause_id)
            if gold is None:
                continue
            total_clauses += 1
            if gold.is_risky:
                gold_risky += 1
            if clause.is_risky:
                predicted_risky += 1
                if clause.evidence_span is not None and clause.evidence_span.match_type != "unverified":
                    grounded_predictions += 1

            if clause.is_risky and gold.is_risky:
                tp += 1
                pred_cats = {c.value for c in clause.risk_categories}
                gold_cats = set(gold.risk_categories)
                if pred_cats & gold_cats:
                    category_hits += 1
            elif clause.is_risky and not gold.is_risky:
                fp += 1
            elif not clause.is_risky and gold.is_risky:
                fn += 1
            else:
                tn += 1

    precision = round(tp / (tp + fp), 4) if (tp + fp) > 0 else 0.0
    recall = round(tp / (tp + fn), 4) if (tp + fn) > 0 else 0.0
    f1 = (
        round(2 * precision * recall / (precision + recall), 4)
        if (precision + recall) > 0
        else 0.0
    )
    cat_rate = round(category_hits / tp, 4) if tp > 0 else 0.0
    grounding_rate = (
        round(grounded_predictions / predicted_risky, 4) if predicted_risky > 0 else 1.0
    )

    n_docs = len(results)
    total_cost = estimate_cost_usd(model_name, total_prompt, total_completion)
    avg_cost = round(total_cost / max(n_docs, 1), 6)
    avg_latency = round(total_latency_ms / max(n_docs, 1), 2)

    roi = compute_roi_breakdown(
        model_name=model_name,
        documents_evaluated=n_docs,
        total_prompt_tokens=total_prompt,
        total_completion_tokens=total_completion,
        total_latency_ms=total_latency_ms,
        manual_review_minutes=manual_review_minutes,
        hourly_reviewer_rate_usd=hourly_reviewer_rate_usd,
    )

    return MethodEvalSummary(
        method=method,
        model_name=model_name,
        documents_evaluated=n_docs,
        total_clauses=total_clauses,
        gold_risky_clauses=gold_risky,
        predicted_risky_clauses=predicted_risky,
        tp=tp,
        fp=fp,
        fn=fn,
        tn=tn,
        precision=precision,
        recall=recall,
        f1=f1,
        category_match_rate=cat_rate,
        quote_grounding_rate=grounding_rate,
        total_llm_calls=extractor_calls + critic_calls,
        extractor_calls=extractor_calls,
        critic_calls=critic_calls,
        false_positives_filtered=fp_filtered,
        total_retries=total_retries,
        total_prompt_tokens=total_prompt,
        total_completion_tokens=total_completion,
        total_tokens=total_prompt + total_completion,
        total_latency_ms=round(total_latency_ms, 2),
        avg_latency_ms_per_contract=avg_latency,
        total_cost_usd=total_cost,
        avg_cost_usd_per_contract=avg_cost,
        roi=roi,
    )
