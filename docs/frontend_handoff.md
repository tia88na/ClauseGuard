# Next.js Frontend Handoff — Model & API Integration (v1.0)

Bu doküman, Next.js arayüzünü geliştirecek ekip arkadaşının **ClauseGuard Two-Stage (Extractor + Critic)** analiz pipeline'ına en hızlı şekilde bağlanması için hazırlanmıştır.

## 1. Hemen Kullanabileceğin Hazır Dosyalar

- **TypeScript tipleri & Türkçe kategori etiketleri:** `frontend/types/clauseguard.ts`
- **Hazır `fetch` API istemcisi:** `frontend/lib/api.ts`
- **Backend olmadan UI çizmek için örnek yanıt (`kira_01`):** `examples/sample_analysis_response.json`

Next.js projenin içine `frontend/types/clauseguard.ts` ve `frontend/lib/api.ts` dosyalarını doğrudan kopyalayabilirsin.

## 2. Backend'i Yerelde Çalıştırma

```bash
source venv/bin/activate
uvicorn src.api:app --reload --port 8000
```

- Swagger / canlı endpoint testi: `http://localhost:8000/docs`
- CORS varsayılan olarak `http://localhost:3000` ve `http://127.0.0.1:3000` için açıktır.
- Next.js `.env.local` içine opsiyonel olarak şunu ekleyebilirsin:
  ```env
  NEXT_PUBLIC_API_URL=http://localhost:8000
  ```

## 3. Endpoint Özeti

| Method & Path | Ne İşe Yarar? |
|---|---|
| `GET /health` | API sağlık kontrolü |
| `GET /api/categories` | 12 hedef risk kategorisi ve Türkçe açıklamaları |
| `GET /api/demo-contracts` | Tek tıkla demo için hazır sözleşme listesi (`kira_01`, `nda_01`, `hizmet_01`...) |
| `POST /api/analyze-demo/{dataset_id}` | Hazır demo sözleşmeyi dosya yüklemeden analiz eder (canlı sunum için ideal) |
| `POST /api/analyze-text` | Yapıştırılan sözleşme metnini analiz eder (`{ text, perspective }`) |
| `POST /api/analyze-file` | PDF / DOCX / TXT dosyası yükleyip analiz eder (`multipart/form-data`: `file`, `perspective`) |

## 4. Sözleşme Metninde Kırmızı Vurgulama (Highlight) Nasıl Yapılır?

Backend yanıtındaki `raw_text` üzerinde her riskli maddenin (`clause.is_risky === true`) iki ofseti vardır:
- `clause.evidence_span?.utf16_start` / `utf16_end`: **Riskli alıntının** birebir konumu (tercih edilen kırmızı vurgu).
- `clause.clause_utf16_start` / `clause_utf16_end`: **Tüm maddenin** konumu (`evidence_span` null ise yedek olarak kullan).

> **Önemli:** JavaScript'te `string.slice(start, end)` UTF-16 indeksleri kullanır; bu yüzden her zaman `utf16_start` / `utf16_end` alanlarını kullan.

Örnek React/TSX kullanım mantığı:
```ts
const span = clause.evidence_span;
const start = span ? span.utf16_start : clause.clause_utf16_start;
const end = span ? span.utf16_end : clause.clause_utf16_end;
const highlightedText = result.raw_text?.slice(start, end);
```

## 5. Kartlarda Gösterilecek Alanlar

Her riskli madde kartında şu alanlar hazır gelir:
- `clause.heading` (ör. `"Madde 3"`)
- `clause.severity` (`"high" | "medium" | "low"`)
- `clause.risk_categories` → Türkçe etiket için `RISK_CATEGORY_LABELS_TR[cat]`
- `clause.evidence_quote` (kaynak sözleşmeden birebir alıntı)
- `clause.explanation_tr` (sade Türkçe risk açıklaması)
- `clause.safer_alternative_tr` (güvenli alternatif madde önerisi)
- `clause.critic_verdict` (`"confirmed" | "revised" | "rejected_false_positive" | "confirmed_safe"`)
- Üst özet barı için: `result.risky_clause_count / result.total_clauses`, `result.metrics.latency_ms`, `result.metrics.estimated_cost_usd`, `result.metrics.false_positives_filtered`.
