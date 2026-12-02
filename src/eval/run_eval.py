"""Offline benchmark & evaluation runner for ClauseGuard (R5, R6, R7).

Runs Methods A (single_prompt), B (chunked_checklist), and C (two_stage_extractor_critic)
over the 6 bundled Turkish contracts (48 clauses, 18 planted risks) using the same model,
clause IDs, and party perspectives, then scores against data/labels/demo_risk_draft.jsonl.

Usage:
    python -m src.eval.run_eval
    python -m src.eval.run_eval --methods single_prompt chunked_checklist two_stage_extractor_critic
    python -m src.eval.run_eval --datasets kira_01 nda_01 --output data/eval_results.json
"""

from __future__ import annotations

import argparse
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from src.analysis import AnalysisMethod, create_analyzer
from src.analysis.llm_client import StructuredClientProtocol, StructuredLLMClient
from src.eval.metrics import (
    MethodEvalSummary,
    compute_method_summary,
    load_gold_labels,
)

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_MANIFEST_PATH = ROOT / "data" / "demo_manifest.json"
DEFAULT_PROCESSED_DIR = ROOT / "data" / "processed"
DEFAULT_LABELS_PATH = ROOT / "data" / "labels" / "demo_risk_draft.jsonl"
DEFAULT_OUTPUT_JSON = ROOT / "data" / "eval_results.json"


def load_demo_corpus(
    *,
    manifest_path: Path = DEFAULT_MANIFEST_PATH,
    processed_dir: Path = DEFAULT_PROCESSED_DIR,
    dataset_ids: list[str] | None = None,
) -> list[tuple[str, str, dict[str, Any]]]:
    """Return list of (dataset_id, perspective, processed_document) tuples."""
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    catalog = manifest.get("catalog", [])
    selected = set(dataset_ids) if dataset_ids else None

    items: list[tuple[str, str, dict[str, Any]]] = []
    for entry in catalog:
        ds_id = entry["dataset_id"]
        if selected is not None and ds_id not in selected:
            continue
        doc_path = processed_dir / f"{ds_id}.json"
        if not doc_path.exists():
            raise FileNotFoundError(f"Processed demo document not found: {doc_path}")
        doc = json.loads(doc_path.read_text(encoding="utf-8"))
        items.append((ds_id, entry["perspective"], doc))
    return items


def evaluate_methods(
    *,
    methods: list[AnalysisMethod],
    client: StructuredClientProtocol | None = None,
    model_name: str | None = None,
    dataset_ids: list[str] | None = None,
    labels_path: Path = DEFAULT_LABELS_PATH,
    manual_review_minutes: float = 15.0,
    hourly_reviewer_rate_usd: float = 25.0,
) -> dict[str, Any]:
    """Run all selected methods on the corpus and return a structured evaluation report."""
    shared_client = client or StructuredLLMClient(model_name=model_name)
    corpus = load_demo_corpus(dataset_ids=dataset_ids)
    gold_labels = load_gold_labels(labels_path)

    summaries: list[MethodEvalSummary] = []
    per_method_docs: dict[str, list[dict[str, Any]]] = {}

    for method in methods:
        analyzer = create_analyzer(method=method, client=shared_client)
        doc_results = []
        per_method_docs[method.value] = []
        for ds_id, perspective, doc in corpus:
            res = analyzer.analyze_document(
                doc, perspective=perspective, include_raw_text=False
            )
            doc_results.append(res)
            per_method_docs[method.value].append(
                {
                    "dataset_id": ds_id,
                    "document_id": res.document_id,
                    "perspective": perspective,
                    "total_clauses": res.total_clauses,
                    "risky_clause_count": res.risky_clause_count,
                    "latency_ms": res.metrics.latency_ms,
                    "prompt_tokens": res.metrics.prompt_tokens,
                    "completion_tokens": res.metrics.completion_tokens,
                    "estimated_cost_usd": res.metrics.estimated_cost_usd,
                }
            )

        summary = compute_method_summary(
            method=method.value,
            results=doc_results,
            gold_labels=gold_labels,
            manual_review_minutes=manual_review_minutes,
            hourly_reviewer_rate_usd=hourly_reviewer_rate_usd,
        )
        summaries.append(summary)

    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "model_name": shared_client.model_name,
        "labels_file": str(labels_path.relative_to(ROOT))
        if labels_path.is_relative_to(ROOT)
        else str(labels_path),
        "datasets": [ds_id for ds_id, _, _ in corpus],
        "methods": [s.to_dict() for s in summaries],
        "per_document": per_method_docs,
    }


def render_markdown_report(report: dict[str, Any]) -> str:
    """Render a Markdown table summarizing R5/R6/R7 evaluation results."""
    lines = [
        "# ClauseGuard Evaluation Report (Measured Results)",
        "",
        f"- **Generated at:** `{report['generated_at']}`",
        f"- **Model:** `{report['model_name']}`",
        f"- **Datasets ({len(report['datasets'])}):** `{', '.join(report['datasets'])}`",
        f"- **Gold Labels:** `{report['labels_file']}`",
        "",
        "## Method Comparison (R5 & R6)",
        "",
        "| Method | TP | FP | FN | Precision | Recall | F1 | Category Match | Grounding | LLM Calls | Avg Latency (s) | Cost / Contract ($) |",
        "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
    ]
    for m in report["methods"]:
        lines.append(
            f"| `{m['method']}` | {m['tp']} | {m['fp']} | {m['fn']} | "
            f"{m['precision']:.3f} | {m['recall']:.3f} | {m['f1']:.3f} | "
            f"{m['category_match_rate']:.3f} | {m['quote_grounding_rate']:.3f} | "
            f"{m['total_llm_calls']} | {m['avg_latency_ms_per_contract'] / 1000:.2f} | "
            f"${m['avg_cost_usd_per_contract']:.6f} |"
        )

    lines.extend(["", "## Quantitative User Value & Cost Breakdown (R7)", ""])
    for m in report["methods"]:
        roi = m["roi"]
        lines.append(f"### `{m['method']}`")
        lines.append(f"- **Time:** {roi['time_formula']}")
        lines.append(f"- **API Cost:** {roi['cost_formula']}")
        lines.append(
            f"- **Manual Baseline vs System:** ${roi['manual_cost_per_contract_usd']:.2f} "
            f"({roi['manual_review_minutes_per_contract']:.0f} min @ ${roi['hourly_reviewer_rate_usd']:.0f}/hr) "
            f"vs ${roi['api_cost_per_contract_usd']:.6f} -> **Net savings: ${roi['net_savings_per_contract_usd']:.4f} / contract**"
        )
        lines.append("")
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Run ClauseGuard A/B/C evaluation on the 6-contract demo corpus."
    )
    parser.add_argument(
        "--methods",
        nargs="+",
        choices=[m.value for m in AnalysisMethod],
        default=[
            AnalysisMethod.SINGLE_PROMPT.value,
            AnalysisMethod.CHUNKED_CHECKLIST.value,
            AnalysisMethod.TWO_STAGE_EXTRACTOR_CRITIC.value,
        ],
        help="Analysis methods to evaluate.",
    )
    parser.add_argument(
        "--datasets",
        nargs="+",
        default=None,
        help="Optional subset of dataset IDs (default: all 6 contracts).",
    )
    parser.add_argument(
        "--model",
        default=None,
        help="Override MODEL_NAME from .env.",
    )
    parser.add_argument(
        "--manual-minutes",
        type=float,
        default=15.0,
        help="Baseline manual review time in minutes per contract (default: 15.0).",
    )
    parser.add_argument(
        "--hourly-rate-usd",
        type=float,
        default=25.0,
        help="Baseline manual reviewer hourly rate in USD (default: 25.0).",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=DEFAULT_OUTPUT_JSON,
        help="Output JSON path (default: data/eval_results.json).",
    )
    parser.add_argument(
        "--markdown-out",
        type=Path,
        default=None,
        help="Optional Markdown report path.",
    )
    args = parser.parse_args()

    selected_methods = [AnalysisMethod(m) for m in args.methods]
    report = evaluate_methods(
        methods=selected_methods,
        model_name=args.model,
        dataset_ids=args.datasets,
        manual_review_minutes=args.manual_minutes,
        hourly_reviewer_rate_usd=args.hourly_rate_usd,
    )

    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(
        json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    md = render_markdown_report(report)
    if args.markdown_out:
        args.markdown_out.parent.mkdir(parents=True, exist_ok=True)
        args.markdown_out.write_text(md, encoding="utf-8")

    print(md)
    print(f"\nSaved JSON report -> {args.output}")


if __name__ == "__main__":
    main()
