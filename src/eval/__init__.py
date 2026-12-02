"""ClauseGuard offline evaluation package (R5, R6, R7)."""

from src.eval.metrics import (
    MethodEvalSummary,
    RoiBreakdown,
    compute_method_summary,
    compute_roi_breakdown,
    load_gold_labels,
)

__all__ = [
    "MethodEvalSummary",
    "RoiBreakdown",
    "compute_method_summary",
    "compute_roi_breakdown",
    "load_gold_labels",
]
