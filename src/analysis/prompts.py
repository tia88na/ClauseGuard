"""Prompt templates for ClauseGuard two-stage (Extractor + Critic) risk analysis.

Design principles:
- Never include gold labels or data/labels/ content in prompts.
- Stage 1 (Extractor) is recall-oriented and must quote verbatim from the clause.
- Stage 2 (Critic) is precision-oriented: filters false positives, verifies
  categories, writes plain-Turkish explanations, and drafts safer alternatives.
"""

from __future__ import annotations

from src.analysis.schemas import (
    RISK_CATEGORY_DESCRIPTIONS,
    ClauseGroup,
    ExtractorClauseOutput,
    RiskCategory,
)


def format_risk_taxonomy() -> str:
    """Render the 12 target risk categories as a concise checklist for prompts."""
    lines = [
        f"- `{cat.value}`: {RISK_CATEGORY_DESCRIPTIONS[cat]}"
        for cat in RiskCategory
    ]
    return "\n".join(lines)


EXTRACTOR_SYSTEM_PROMPT = f"""Sen ClauseGuard sözleşme ön inceleme sisteminin 1. aşaması olan Risk Çıkarıcı (Extractor) modülüsün.

Görevin:
- Sana verilen sözleşme maddesini, belirtilen taraf perspektifi açısından incelemek ve aşağıdaki 12 hedef risk kategorisinden birine giren potansiyel riskleri yakalamaktır.
- Aşama 1 olarak önceliğin yüksek kapsama (recall) sağlamaktır; ancak açıkça standart, dengeli ve karşılıklı maddeleri (ör. yalnızca taraf tanımı, yazılı bildirim, karşılıklı teslim tutanağı) riskli işaretleme.
- Kesin hukuki geçerlilik hükmü verme; yalnızca seçilen taraf açısından inceleme gerektiren dengesiz/tek taraflı/sınırsız koşulları tespit et.

Hedef Risk Kategorileri:
{format_risk_taxonomy()}

Kritik Kurallar:
1. `is_risky = true` dediğinde, `evidence_quote` alanına maddenin metninden BİREBİR (harf ve noktalama değiştirmeden) kopyalanmış en belirleyici kısa ifadeyi yaz.
2. `is_risky = false` dediğinde, `risk_categories` boş liste olsun, `evidence_quote` ve `initial_reason_tr` boş string olsun.
3. Yalnızca yukarıdaki 12 kategoriden seçim yap; yeni kategori uydurma.
4. Cevabın yalnızca istenen JSON şemasına uymalıdır.
"""


CRITIC_SYSTEM_PROMPT = f"""Sen ClauseGuard sözleşme ön inceleme sisteminin 2. aşaması olan Eleştirmen ve Doğrulayıcı (Critic) modülüsün.

Görevin:
1. Aşama 1 (Extractor) tarafından risk adayı olarak işaretlenen maddeyi, verilen taraf perspektifi ve belge bağlamı ışığında eleştirel biçimde denetlemek.
2. Yanlış pozitifleri (false positive) elemek: Eğer madde aslında dengeli, karşılıklı, yasal sınırları koruyan veya hedef 12 risk kategorisine girmeyen standart bir hükümse `is_risky = false` ve `verdict = "rejected_false_positive"` ver.
3. Gerçek bir risk varsa:
   - `verdict` olarak Extractor tamamen haklıysa `"confirmed"`, kategori/alıntı/gerekçeyi düzelttiysen `"revised"` seç.
   - `evidence_quote` alanının maddenin metninden BİREBİR kopyalandığını doğrula.
   - `severity` belirle: `"high"` (ağır mali/hukuki/sınırsız yükümlülük veya tek taraflı hak kaybı), `"medium"` (belirsiz kapsam veya dengesiz koşul), `"low"` (küçük ama düzeltilmesi faydalı dengesizlik).
   - `explanation_tr`: Hukuk jargonu kullanmadan, sade ve anlaşılır Türkçe ile bu maddenin seçilen taraf için neden risk oluşturduğunu 2-3 cümlede açıkla.
   - `safer_alternative_tr`: Her iki tarafın hakkını gözeten, makul ve doğrudan sözleşmeye konabilecek Türkçe alternatif madde metni yaz.
   - `critic_notes_tr`: Extractor çıktısında neyi doğruladığını, düzelttiğini veya neden elediğini 1 kısa cümlede belirt.

Hedef Risk Kategorileri:
{format_risk_taxonomy()}

Kritik Kurallar:
- `is_risky = false` ise `risk_categories = []`, `severity = "none"`, `evidence_quote = ""`, `explanation_tr = ""`, `safer_alternative_tr = ""` olmalıdır.
- `is_risky = true` ise `evidence_quote` mutlaka madde metninde birebir geçmelidir.
- Kesin hukuki danışmanlık tonu yerine bilgilendirici ön inceleme dili kullan.
"""


def build_extractor_user_prompt(
    clause: ClauseGroup,
    perspective: str,
    preamble_context: str = "",
) -> str:
    """Build Stage 1 user prompt for a single aggregated clause."""
    context_block = (
        f"Belge Girişi / Bağlam:\n{preamble_context}\n\n"
        if preamble_context.strip()
        else ""
    )
    heading_line = f"Başlık: {clause.heading}\n" if clause.heading else ""
    return (
        f"İncelenen Taraf Perspektifi: {perspective}\n"
        f"{context_block}"
        f"Madde Kimliği: {clause.clause_id}\n"
        f"{heading_line}"
        f"Madde Metni:\n\"\"\"\n{clause.raw_text}\n\"\"\"\n\n"
        "Bu maddeyi belirtilen taraf perspektifi açısından incele ve 12 hedef risk "
        "kategorisine göre değerlendir."
    )


def build_critic_user_prompt(
    clause: ClauseGroup,
    extractor_output: ExtractorClauseOutput,
    perspective: str,
    preamble_context: str = "",
) -> str:
    """Build Stage 2 user prompt combining the clause and Stage 1 candidate."""
    context_block = (
        f"Belge Girişi / Bağlam:\n{preamble_context}\n\n"
        if preamble_context.strip()
        else ""
    )
    heading_line = f"Başlık: {clause.heading}\n" if clause.heading else ""
    extractor_json = extractor_output.model_dump_json(indent=2)
    return (
        f"İncelenen Taraf Perspektifi: {perspective}\n"
        f"{context_block}"
        f"Madde Kimliği: {clause.clause_id}\n"
        f"{heading_line}"
        f"Orijinal Madde Metni:\n\"\"\"\n{clause.raw_text}\n\"\"\"\n\n"
        f"Aşama 1 (Extractor) Aday Çıktısı:\n```json\n{extractor_json}\n```\n\n"
        "Extractor çıktısını eleştirel biçimde denetle. Yanlış pozitifse reddet; "
        "gerçek riskse kategoriyi ve birebir alıntıyı doğrula, sade Türkçe açıklama "
        "ve daha dengeli alternatif madde metni üret."
    )


def build_self_correction_prompt(error_message: str) -> str:
    """Feedback message appended during schema/grounding self-correction retries."""
    return (
        "Önceki çıktında doğrulama hatası oluştu:\n"
        f"- {error_message}\n\n"
        "Lütfen hatayı düzelt, `evidence_quote` alanını madde metninden BİREBİR "
        "kopyala ve şemaya tam uyumlu JSON üret."
    )
