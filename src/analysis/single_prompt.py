"""Method A: Single prompt baseline.

Owner: Evaluation & Testing.

The whole contract (every clause with its id) goes to the model in ONE call, and the
model returns a verdict for every clause. Cheapest and fastest method; it sees the
full context but has to judge many clauses at once.
"""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict

from src.analysis.baseline_common import (
    ClauseVerdict,
    make_usage,
    quote_in_text,
    to_clause_risk,
)
from src.analysis.extractor_critic import _register_everywhere
from src.analysis.llm_client import StructuredClientProtocol, StructuredLLMClient
from src.analysis.prompts import format_risk_taxonomy
from src.analysis.schemas import AnalysisMethod
from src.schemas import ClauseRisk, Usage

SYSTEM_PROMPT = f"""Sen ClauseGuard sözleşme ön inceleme sistemisin.

Görevin:
- Sana bir sözleşmenin TÜM maddeleri, her biri kendi kimliğiyle birlikte verilecek.
- Her maddeyi belirtilen taraf perspektifi açısından incele ve aşağıdaki 12 hedef risk kategorisinden birine giren dengesiz, tek taraflı veya sınırsız bir koşul içerip içermediğine karar ver.
- Açıkça dengeli, karşılıklı veya makul sınırlar koyan maddeleri riskli işaretleme.
- Kesin hukuki geçerlilik hükmü verme; bilgilendirici ön inceleme dili kullan.

Hedef Risk Kategorileri:
{format_risk_taxonomy()}

Kritik Kurallar:
1. Sana verilen HER madde için tam olarak bir sonuç döndür; madde kimliğini (`clause_id`) aynen kopyala, yeni kimlik uydurma.
2. `is_risky = true` ise: en az bir kategori seç, `evidence_quote` alanına o maddenin metninden BİREBİR kopyalanmış kısa bir ifade yaz, `explanation_tr` alanında sade Türkçeyle 1-2 cümlede nedenini açıkla, `safer_alternative_tr` alanına daha dengeli bir madde metni öner.
3. `is_risky = false` ise: `risk_categories` boş liste, diğer metin alanları boş string olsun.
4. Yalnızca yukarıdaki 12 kategoriden seçim yap.
5. Cevabın yalnızca istenen JSON şemasına uymalıdır.
"""


class DocumentVerdictItem(ClauseVerdict):
    """A clause verdict that also names its clause."""

    model_config = ConfigDict(extra="forbid")

    clause_id: str


class DocumentVerdicts(BaseModel):
    """Model output for a whole contract."""

    model_config = ConfigDict(extra="forbid")

    clauses: list[DocumentVerdictItem]


def build_user_prompt(clauses: list[dict], perspective: str) -> str:
    parts = [f"İncelenen Taraf Perspektifi: {perspective}", "", "Sözleşme Maddeleri:"]
    for clause in clauses:
        heading = f" ({clause['heading']})" if clause.get("heading") else ""
        parts.append(
            f"\n[clause_id: {clause['clause_id']}]{heading}\n\"\"\"\n{clause['raw_text']}\n\"\"\""
        )
    parts.append(
        f"\nToplam {len(clauses)} madde var. Her madde için bir sonuç döndür."
    )
    return "\n".join(parts)


def make_validator(clauses: list[dict]):
    """Reject output with missing, unknown or duplicate ids, or quotes not in the clause."""
    texts = {c["clause_id"]: c["raw_text"] for c in clauses}

    def _validate(output: DocumentVerdicts) -> str | None:
        ids = [item.clause_id for item in output.clauses]
        unknown = [i for i in ids if i not in texts]
        if unknown:
            return f"Bilinmeyen clause_id: {unknown}. Yalnızca verilen kimlikleri kullan."
        if len(ids) != len(set(ids)):
            return "Aynı clause_id birden fazla kez döndürüldü. Her madde için tek sonuç ver."
        missing = [i for i in texts if i not in ids]
        if missing:
            return f"Şu maddeler için sonuç yok: {missing}. Her madde için bir sonuç döndür."
        for item in output.clauses:
            if item.is_risky and not quote_in_text(item.evidence_quote, texts[item.clause_id]):
                return (
                    f"{item.clause_id} için evidence_quote ('{item.evidence_quote}') madde "
                    "metninde birebir bulunamadı. Alıntıyı madde metninden değiştirmeden kopyala."
                )
        return None

    return _validate


def analyze(
    clauses: list[dict],
    *,
    perspective: str,
    client: StructuredClientProtocol,
) -> tuple[list[ClauseRisk], Usage]:
    """Run Method A with the given client (tests pass a mock client)."""
    if not clauses:
        return [], make_usage(client.model_name, 0, 0, 0)
    call = client.parse_structured(
        system_prompt=SYSTEM_PROMPT,
        user_prompt=build_user_prompt(clauses, perspective),
        response_model=DocumentVerdicts,
        post_validator=make_validator(clauses),
    )
    by_id = {item.clause_id: item for item in call.parsed.clauses}
    verdicts = [to_clause_risk(c["clause_id"], by_id[c["clause_id"]]) for c in clauses]
    usage = make_usage(
        client.model_name, call.prompt_tokens, call.completion_tokens, call.retries
    )
    return verdicts, usage


@_register_everywhere("single_prompt")
def run(
    clauses: list[dict],
    *,
    document_context: str,
    perspective: str,
) -> tuple[list[ClauseRisk], Usage]:
    """Entry point used by src/pipeline.py."""
    return analyze(clauses, perspective=perspective, client=StructuredLLMClient())


class SinglePromptAnalyzer:
    """Class interface for src/api.py: runs Method A and returns a DocumentAnalysisResult."""

    def __init__(self, client: StructuredClientProtocol | None = None, *, model_name: str | None = None):
        self.client = client or StructuredLLMClient(model_name=model_name)

    def analyze_document(self, document: dict, *, perspective: str, include_raw_text: bool = True):
        from src.analysis.baseline_common import build_document_result

        def _run(clauses, _context):
            verdicts, usage = analyze(clauses, perspective=perspective, client=self.client)
            return verdicts, usage, 1

        return build_document_result(document, perspective=perspective, method=AnalysisMethod.SINGLE_PROMPT,
                                     client=self.client, analyze_fn=_run, include_raw_text=include_raw_text)
