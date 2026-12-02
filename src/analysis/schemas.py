"""Pydantic schemas for the ClauseGuard analysis pipeline and API contract.

Aligned with:
- docs/handoff.md (v1.0 data interface & recommended model output)
- docs/annotation_guide.md (12 target risk categories)
- Next.js frontend highlight requirements (UTF-16 offsets alongside Python offsets)
"""

from __future__ import annotations

from enum import Enum
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

SCHEMA_VERSION = "1.0"


class RiskCategory(str, Enum):
    """Project-level target risk categories from docs/annotation_guide.md."""

    UNILATERAL_CHANGE = "unilateral_change"
    UNCONDITIONAL_FORFEITURE = "unconditional_forfeiture"
    UNLIMITED_LIABILITY = "unlimited_liability"
    DISPROPORTIONATE_PENALTY = "disproportionate_penalty"
    BROAD_IP_TRANSFER = "broad_ip_transfer"
    MANDATORY_DISCLOSURE_BLOCK = "mandatory_disclosure_block"
    BLANKET_WAIVER = "blanket_waiver"
    OPEN_ENDED_PAYMENT = "open_ended_payment"
    ASYMMETRIC_TERMINATION = "asymmetric_termination"
    UNRESTRICTED_ACCESS = "unrestricted_access"
    OVERBROAD_NONCOMPETE = "overbroad_noncompete"
    UNBOUNDED_SCOPE = "unbounded_scope"


RISK_CATEGORY_DESCRIPTIONS: dict[RiskCategory, str] = {
    RiskCategory.UNILATERAL_CHANGE: (
        "Tek taraflı, sınırı belirsiz bedel veya sözleşme koşulu değişikliği."
    ),
    RiskCategory.UNCONDITIONAL_FORFEITURE: (
        "İfa edilmiş yükümlülüklere veya alınmayan hizmete rağmen bedel/teminatın koşulsuz tutulması."
    ),
    RiskCategory.UNLIMITED_LIABILITY: (
        "Kusur, konu veya tutar bakımından geniş ve sınırsız sorumluluk."
    ),
    RiskCategory.DISPROPORTIONATE_PENALTY: (
        "Küçük ihlale karşılık yüksek sabit cezai şart ve üst sınır yokluğu."
    ),
    RiskCategory.BROAD_IP_TRANSFER: (
        "Sözleşmeyle ilgisiz veya önceki fikri çalışmaların da devri."
    ),
    RiskCategory.MANDATORY_DISCLOSURE_BLOCK: (
        "Kanunen zorunlu açıklamalar için dahi istisna bırakmayan gizlilik yasağı."
    ),
    RiskCategory.BLANKET_WAIVER: (
        "İtiraz, talep veya karşı taraf sorumluluğundan kapsamlı peşin feragat."
    ),
    RiskCategory.OPEN_ENDED_PAYMENT: (
        "Ödeme yükümlülüğünün ya da ödeme bekleyişinin süresiz/belirsiz olması."
    ),
    RiskCategory.ASYMMETRIC_TERMINATION: (
        "Bir tarafa serbest fesih yetkisi tanınırken diğerine çıkış yasağı veya ağır kısıt getirilmesi."
    ),
    RiskCategory.UNRESTRICTED_ACCESS: (
        "Denetim bahanesiyle proje dışı özel veri veya hesaplara sınırsız erişim."
    ),
    RiskCategory.OVERBROAD_NONCOMPETE: (
        "Faaliyet, süre ve coğrafya bakımından aşırı geniş rekabet kısıtı."
    ),
    RiskCategory.UNBOUNDED_SCOPE: (
        "Ek iş ve düzeltmelerin ücret, süre veya sayı sınırı olmaması."
    ),
}


class Severity(str, Enum):
    NONE = "none"
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"


class CriticVerdict(str, Enum):
    CONFIRMED = "confirmed"
    REVISED = "revised"
    REJECTED_FALSE_POSITIVE = "rejected_false_positive"
    CONFIRMED_SAFE = "confirmed_safe"


class AnalysisMethod(str, Enum):
    SINGLE_PROMPT = "single_prompt"
    CHUNKED_CHECKLIST = "chunked_checklist"
    TWO_STAGE_EXTRACTOR_CRITIC = "two_stage_extractor_critic"


class ClauseGroup(BaseModel):
    """Aggregated clause produced by grouping chunks with the same clause_id."""

    model_config = ConfigDict(extra="forbid")

    clause_id: str
    clause_index: int
    kind: Literal["clause", "paragraph", "preamble"]
    heading: str | None = None
    raw_text: str
    text: str
    char_start: int = Field(ge=0)
    char_end: int = Field(ge=0)
    utf16_start: int = Field(ge=0)
    utf16_end: int = Field(ge=0)
    pages: list[int] = Field(default_factory=list)
    part_count: int = Field(default=1, ge=1)


class QuoteSpan(BaseModel):
    """Verified character offsets of an evidence_quote inside document raw_text.

    Includes both Python Unicode code-point indices (char_start/char_end) and
    JavaScript UTF-16 code-unit indices (utf16_start/utf16_end) so Next.js can
    slice strings accurately even when emojis or supplementary Unicode appear.
    """

    model_config = ConfigDict(extra="forbid")

    char_start: int = Field(ge=0)
    char_end: int = Field(ge=0)
    utf16_start: int = Field(ge=0)
    utf16_end: int = Field(ge=0)
    match_type: Literal["exact_raw", "normalized_fallback", "unverified"]


class ExtractorClauseOutput(BaseModel):
    """Stage 1 (Extractor) structured LLM output — recall-oriented risk candidate."""

    model_config = ConfigDict(extra="forbid")

    is_risky: bool = Field(
        description="Whether this clause contains a potential risk for the target perspective."
    )
    risk_categories: list[RiskCategory] = Field(
        default_factory=list,
        description="One or more target risk categories if is_risky is true; empty otherwise.",
    )
    evidence_quote: str = Field(
        default="",
        description="Verbatim quote copied directly from the clause text supporting the risk.",
    )
    initial_reason_tr: str = Field(
        default="",
        description="Short plain-Turkish initial reasoning for why this clause may be risky.",
    )
    confidence: float = Field(
        ge=0.0,
        le=1.0,
        description="Model confidence score between 0.0 and 1.0.",
    )

    @model_validator(mode="after")
    def validate_consistency(self) -> ExtractorClauseOutput:
        if self.is_risky:
            if not self.risk_categories:
                raise ValueError(
                    "risk_categories must contain at least one category when is_risky is True."
                )
            if not self.evidence_quote.strip():
                raise ValueError(
                    "evidence_quote must be non-empty when is_risky is True."
                )
            if not self.initial_reason_tr.strip():
                raise ValueError(
                    "initial_reason_tr must be non-empty when is_risky is True."
                )
        else:
            if self.risk_categories:
                raise ValueError(
                    "risk_categories must be empty when is_risky is False."
                )
        return self


class CriticClauseOutput(BaseModel):
    """Stage 2 (Critic) structured LLM output — precision-oriented verification & rewrite."""

    model_config = ConfigDict(extra="forbid")

    verdict: CriticVerdict = Field(
        description="Critic decision on the Stage 1 extraction."
    )
    is_risky: bool = Field(
        description="Final verified risk decision after critical review."
    )
    risk_categories: list[RiskCategory] = Field(
        default_factory=list,
        description="Verified risk categories if is_risky is true; empty otherwise.",
    )
    severity: Severity = Field(
        description="Risk severity: high, medium, low when risky; none when safe."
    )
    evidence_quote: str = Field(
        default="",
        description="Exact verbatim quote from the clause proving the risk.",
    )
    explanation_tr: str = Field(
        default="",
        description="Plain-Turkish explanation of why this clause is risky for the selected party.",
    )
    safer_alternative_tr: str = Field(
        default="",
        description="Balanced, safer alternative clause wording in Turkish.",
    )
    critic_notes_tr: str = Field(
        default="",
        description="Short note explaining what the critic verified, revised, or filtered out.",
    )

    @model_validator(mode="after")
    def validate_consistency(self) -> CriticClauseOutput:
        if self.is_risky:
            if self.verdict in {
                CriticVerdict.REJECTED_FALSE_POSITIVE,
                CriticVerdict.CONFIRMED_SAFE,
            }:
                raise ValueError(
                    f"verdict '{self.verdict.value}' contradicts is_risky=True."
                )
            if not self.risk_categories:
                raise ValueError(
                    "risk_categories must not be empty when is_risky is True."
                )
            if self.severity == Severity.NONE:
                raise ValueError("severity cannot be 'none' when is_risky is True.")
            if not self.evidence_quote.strip():
                raise ValueError(
                    "evidence_quote must be non-empty when is_risky is True."
                )
            if not self.explanation_tr.strip():
                raise ValueError(
                    "explanation_tr must be non-empty when is_risky is True."
                )
            if not self.safer_alternative_tr.strip():
                raise ValueError(
                    "safer_alternative_tr must be non-empty when is_risky is True."
                )
        else:
            if self.verdict in {CriticVerdict.CONFIRMED, CriticVerdict.REVISED}:
                raise ValueError(
                    f"verdict '{self.verdict.value}' contradicts is_risky=False."
                )
            if self.risk_categories:
                raise ValueError(
                    "risk_categories must be empty when is_risky is False."
                )
            if self.severity != Severity.NONE:
                raise ValueError("severity must be 'none' when is_risky is False.")
        return self


class ChecklistClauseOutput(BaseModel):
    """Method B (Chunked + Checklist) structured LLM output for a single clause."""

    model_config = ConfigDict(extra="forbid")

    is_risky: bool = Field(
        description="Whether this clause contains a risk matching the 12-item checklist."
    )
    risk_categories: list[RiskCategory] = Field(
        default_factory=list,
        description="Matching risk categories if is_risky is true; empty otherwise.",
    )
    severity: Severity = Field(
        description="Risk severity: high, medium, low when risky; none when safe."
    )
    evidence_quote: str = Field(
        default="",
        description="Verbatim quote from the clause proving the risk.",
    )
    explanation_tr: str = Field(
        default="",
        description="Plain-Turkish explanation of why this clause is risky.",
    )
    safer_alternative_tr: str = Field(
        default="",
        description="Balanced, safer alternative clause wording in Turkish.",
    )

    @model_validator(mode="after")
    def validate_consistency(self) -> ChecklistClauseOutput:
        if self.is_risky:
            if not self.risk_categories:
                raise ValueError(
                    "risk_categories must not be empty when is_risky is True."
                )
            if self.severity == Severity.NONE:
                raise ValueError("severity cannot be 'none' when is_risky is True.")
            if not self.evidence_quote.strip():
                raise ValueError(
                    "evidence_quote must be non-empty when is_risky is True."
                )
            if not self.explanation_tr.strip():
                raise ValueError(
                    "explanation_tr must be non-empty when is_risky is True."
                )
            if not self.safer_alternative_tr.strip():
                raise ValueError(
                    "safer_alternative_tr must be non-empty when is_risky is True."
                )
        else:
            if self.risk_categories:
                raise ValueError(
                    "risk_categories must be empty when is_risky is False."
                )
            if self.severity != Severity.NONE:
                raise ValueError("severity must be 'none' when is_risky is False.")
        return self


class SinglePromptClauseItem(BaseModel):
    """One clause entry inside Method A (Single Prompt) document-level structured output."""

    model_config = ConfigDict(extra="forbid")

    clause_id: str = Field(description="Exact clause_id from the input contract.")
    is_risky: bool = Field(description="Whether this clause is risky.")
    risk_categories: list[RiskCategory] = Field(default_factory=list)
    severity: Severity = Field(default=Severity.NONE)
    evidence_quote: str = Field(default="")
    explanation_tr: str = Field(default="")
    safer_alternative_tr: str = Field(default="")

    @model_validator(mode="after")
    def validate_consistency(self) -> SinglePromptClauseItem:
        if self.is_risky:
            if not self.risk_categories:
                raise ValueError(
                    f"clause '{self.clause_id}': risk_categories must not be empty when is_risky is True."
                )
            if self.severity == Severity.NONE:
                raise ValueError(
                    f"clause '{self.clause_id}': severity cannot be 'none' when is_risky is True."
                )
            if not self.evidence_quote.strip():
                raise ValueError(
                    f"clause '{self.clause_id}': evidence_quote must be non-empty when is_risky is True."
                )
        else:
            if self.risk_categories:
                raise ValueError(
                    f"clause '{self.clause_id}': risk_categories must be empty when is_risky is False."
                )
            if self.severity != Severity.NONE:
                raise ValueError(
                    f"clause '{self.clause_id}': severity must be 'none' when is_risky is False."
                )
        return self


class SinglePromptDocumentOutput(BaseModel):
    """Method A (Single Prompt) structured output evaluating all clauses in one call."""

    model_config = ConfigDict(extra="forbid")

    clauses: list[SinglePromptClauseItem] = Field(
        default_factory=list,
        description="Assessment for every clause in the contract keyed by clause_id.",
    )


class ClauseRiskResult(BaseModel):
    """Final per-clause analysis output aligned with docs/handoff.md and Next.js UI."""

    model_config = ConfigDict(extra="forbid")

    document_id: str
    clause_id: str
    clause_index: int
    heading: str | None = None
    clause_text: str

    # Core handoff.md fields
    is_risky: bool
    risk_categories: list[RiskCategory] = Field(default_factory=list)
    evidence_quote: str = ""
    explanation_tr: str = ""
    safer_alternative_tr: str = ""

    # Extended fields for UI highlighting & two-stage transparency
    severity: Severity = Severity.NONE
    evidence_span: QuoteSpan | None = None
    clause_char_start: int = Field(ge=0)
    clause_char_end: int = Field(ge=0)
    clause_utf16_start: int = Field(ge=0)
    clause_utf16_end: int = Field(ge=0)
    pages: list[int] = Field(default_factory=list)

    critic_verdict: CriticVerdict | None = None
    critic_notes_tr: str = ""
    extractor_initial_risky: bool | None = None


class AnalysisMetrics(BaseModel):
    """Operational telemetry per analyzed contract (for evaluation & UI display)."""

    model_config = ConfigDict(extra="forbid")

    latency_ms: float = Field(default=0.0, ge=0.0)
    prompt_tokens: int = Field(default=0, ge=0)
    completion_tokens: int = Field(default=0, ge=0)
    total_tokens: int = Field(default=0, ge=0)
    estimated_cost_usd: float = Field(default=0.0, ge=0.0)
    retry_count: int = Field(default=0, ge=0)
    extractor_calls: int = Field(default=0, ge=0)
    critic_calls: int = Field(default=0, ge=0)
    false_positives_filtered: int = Field(default=0, ge=0)


class DocumentAnalysisResult(BaseModel):
    """Top-level response returned by two_stage.py and the FastAPI endpoint."""

    model_config = ConfigDict(extra="forbid")

    schema_version: str = SCHEMA_VERSION
    document_id: str
    source_name: str | None = None
    method: AnalysisMethod = AnalysisMethod.TWO_STAGE_EXTRACTOR_CRITIC
    model_name: str
    perspective: str
    total_clauses: int = Field(ge=0)
    risky_clause_count: int = Field(ge=0)
    clauses: list[ClauseRiskResult] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    metrics: AnalysisMetrics = Field(default_factory=AnalysisMetrics)
    raw_text: str | None = None
