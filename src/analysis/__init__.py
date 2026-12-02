"""ClauseGuard LLM analysis package (Methods A, B, and C)."""

from src.analysis.chunked_checklist import ChunkedChecklistAnalyzer
from src.analysis.document_utils import (
    group_clauses,
    python_index_to_utf16,
    verify_and_locate_quote,
)
from src.analysis.llm_client import StructuredClientProtocol
from src.analysis.schemas import (
    RISK_CATEGORY_DESCRIPTIONS,
    AnalysisMethod,
    AnalysisMetrics,
    ChecklistClauseOutput,
    ClauseGroup,
    ClauseRiskResult,
    CriticClauseOutput,
    CriticVerdict,
    DocumentAnalysisResult,
    ExtractorClauseOutput,
    QuoteSpan,
    RiskCategory,
    Severity,
    SinglePromptClauseItem,
    SinglePromptDocumentOutput,
)
from src.analysis.single_prompt import SinglePromptAnalyzer
from src.analysis.two_stage import TwoStageAnalyzer, analyze_document


def create_analyzer(
    method: AnalysisMethod = AnalysisMethod.TWO_STAGE_EXTRACTOR_CRITIC,
    *,
    client: StructuredClientProtocol | None = None,
    model_name: str | None = None,
    always_run_critic: bool = False,
) -> SinglePromptAnalyzer | ChunkedChecklistAnalyzer | TwoStageAnalyzer:
    """Instantiate the requested Python analysis method (A, B, or C)."""
    if method == AnalysisMethod.SINGLE_PROMPT:
        return SinglePromptAnalyzer(client=client, model_name=model_name)
    if method == AnalysisMethod.CHUNKED_CHECKLIST:
        return ChunkedChecklistAnalyzer(client=client, model_name=model_name)
    return TwoStageAnalyzer(
        client=client,
        model_name=model_name,
        always_run_critic=always_run_critic,
    )


__all__ = [
    "RISK_CATEGORY_DESCRIPTIONS",
    "AnalysisMethod",
    "AnalysisMetrics",
    "ChecklistClauseOutput",
    "ChunkedChecklistAnalyzer",
    "ClauseGroup",
    "ClauseRiskResult",
    "CriticClauseOutput",
    "CriticVerdict",
    "DocumentAnalysisResult",
    "ExtractorClauseOutput",
    "QuoteSpan",
    "RiskCategory",
    "Severity",
    "SinglePromptAnalyzer",
    "SinglePromptClauseItem",
    "SinglePromptDocumentOutput",
    "TwoStageAnalyzer",
    "analyze_document",
    "create_analyzer",
    "group_clauses",
    "python_index_to_utf16",
    "verify_and_locate_quote",
]
