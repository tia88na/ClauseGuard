"""Method B: Chunked + risk checklist baseline.

Owner: Evaluation & Testing.

Each clause goes to the model on its own (ONE call per clause), together with the
12-item risk checklist that the model must go through. Compared with Method C it has
no second (Critic) step.
"""

from __future__ import annotations

from src.analysis.baseline_common import (
    ClauseVerdict,
    make_usage,
    quote_in_text,
    to_clause_risk,
)
from src.analysis.extractor_critic import _register_everywhere
from src.analysis.llm_client import StructuredClientProtocol, StructuredLLMClient
from src.analysis.schemas import RISK_CATEGORY_DESCRIPTIONS, AnalysisMethod, RiskCategory
from src.schemas import ClauseRisk, Usage

# Same short document header that Method C gives each clause.
CONTEXT_CHARS = 400


def format_checklist() -> str:
    lines = [
        f"{i}. `{cat.value}`: {RISK_CATEGORY_DESCRIPTIONS[cat]} Bu madde bunu içeriyor mu?"
        for i, cat in enumerate(RiskCategory, start=1)
    ]
    return "\n".join(lines)


SYSTEM_PROMPT = f"""Sen ClauseGuard sözleşme ön inceleme sistemisin.

Görevin:
- Sana bir sözleşmeden TEK bir madde verilecek.
- Aşağıdaki risk kontrol listesini sırayla uygula: her soru için maddenin, belirtilen taraf açısından o riski taşıyıp taşımadığını düşün.
- Listedeki sorulardan en az birine açıkça "evet" diyorsan madde risklidir; aksi hâlde risksizdir.
- Açıkça dengeli, karşılıklı veya makul sınırlar koyan maddeleri riskli işaretleme.
- Kesin hukuki geçerlilik hükmü verme; bilgilendirici ön inceleme dili kullan.

Risk Kontrol Listesi:
{format_checklist()}

Kritik Kurallar:
1. `is_risky = true` ise: "evet" dediğin kategorileri seç, `evidence_quote` alanına madde metninden BİREBİR kopyalanmış kısa bir ifade yaz, `explanation_tr` alanında sade Türkçeyle 1-2 cümlede nedenini açıkla, `safer_alternative_tr` alanına daha dengeli bir madde metni öner.
2. `is_risky = false` ise: `risk_categories` boş liste, diğer metin alanları boş string olsun.
3. Yalnızca listedeki 12 kategoriden seçim yap.
4. Cevabın yalnızca istenen JSON şemasına uymalıdır.
"""


def build_user_prompt(clause: dict, perspective: str, document_context: str) -> str:
    context = document_context[:CONTEXT_CHARS].strip()
    context_block = f"Belge Girişi / Bağlam:\n{context}\n\n" if context else ""
    heading = f"Başlık: {clause['heading']}\n" if clause.get("heading") else ""
    return (
        f"İncelenen Taraf Perspektifi: {perspective}\n"
        f"{context_block}"
        f"Madde Kimliği: {clause['clause_id']}\n"
        f"{heading}"
        f"Madde Metni:\n\"\"\"\n{clause['raw_text']}\n\"\"\"\n\n"
        "Kontrol listesini bu maddeye uygula ve sonucu döndür."
    )


def make_validator(clause_text: str):
    def _validate(output: ClauseVerdict) -> str | None:
        if output.is_risky and not quote_in_text(output.evidence_quote, clause_text):
            return (
                f"evidence_quote ('{output.evidence_quote}') madde metninde birebir "
                "bulunamadı. Alıntıyı madde metninden değiştirmeden kopyala."
            )
        return None

    return _validate


def analyze(
    clauses: list[dict],
    *,
    perspective: str,
    document_context: str,
    client: StructuredClientProtocol,
) -> tuple[list[ClauseRisk], Usage]:
    """Run Method B with the given client (tests pass a mock client)."""
    verdicts: list[ClauseRisk] = []
    prompt_tokens = completion_tokens = retries = 0
    for clause in clauses:
        call = client.parse_structured(
            system_prompt=SYSTEM_PROMPT,
            user_prompt=build_user_prompt(clause, perspective, document_context),
            response_model=ClauseVerdict,
            post_validator=make_validator(clause["raw_text"]),
        )
        verdicts.append(to_clause_risk(clause["clause_id"], call.parsed))
        prompt_tokens += call.prompt_tokens
        completion_tokens += call.completion_tokens
        retries += call.retries
    return verdicts, make_usage(client.model_name, prompt_tokens, completion_tokens, retries)


@_register_everywhere("chunked_checklist")
def run(
    clauses: list[dict],
    *,
    document_context: str,
    perspective: str,
) -> tuple[list[ClauseRisk], Usage]:
    """Entry point used by src/pipeline.py."""
    return analyze(
        clauses,
        perspective=perspective,
        document_context=document_context,
        client=StructuredLLMClient(),
    )


class ChunkedChecklistAnalyzer:
    """Class interface for src/api.py: runs Method B and returns a DocumentAnalysisResult."""

    def __init__(self, client: StructuredClientProtocol | None = None, *, model_name: str | None = None):
        self.client = client or StructuredLLMClient(model_name=model_name)

    def analyze_document(self, document: dict, *, perspective: str, include_raw_text: bool = True):
        from src.analysis.baseline_common import build_document_result

        def _run(clauses, context):
            verdicts, usage = analyze(clauses, perspective=perspective, document_context=context,
                                      client=self.client)
            return verdicts, usage, len(clauses)

        return build_document_result(document, perspective=perspective, method=AnalysisMethod.CHUNKED_CHECKLIST,
                                     client=self.client, analyze_fn=_run, include_raw_text=include_raw_text)
