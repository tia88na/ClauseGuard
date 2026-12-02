# Model & Architecture Report Draft + Presentation Notes — Aleyna Kıran

> Note: These are the Model / Retrieval Engineer's draft contributions (Aleyna Kıran, 220911776), aligned with `docs/report_sections.md` and `docs/handoff.md`. All 17 automated unit tests passed and a live end-to-end smoke test was executed on `data/processed/kira_01.json` using Google Gemini (`gemini-3.5-flash-lite` free tier). Full multi-document Precision/Recall/F1/FPR comparison across Methods A, B, and C remains pending until the Evaluation runner completes on the human-reviewed dataset.

---

## 4. Architecture (Components)

ClauseGuard is structured as a modular, four-layer pipeline that decouples document ingestion, LLM risk reasoning, evaluation, and user presentation through explicit data contracts:

```mermaid
flowchart LR
    UI["Next.js Frontend\n(Upload, Perspective, Red Highlights)"] -->|"HTTP JSON / Multipart\n(UTF-16 offsets)"| API["FastAPI Bridge\n(src/api.py)"]
    API --> DATA["Data Processing\n(src/data/processing.py)"]
    DATA -->|"Document v1.0 JSON\n(raw_text + clause_id chunks)"| GRP["Clause Grouping\n(src/analysis/document_utils.py)"]
    GRP -->|"Aggregated clause +\npreamble context"| EXT["Stage 1: Extractor\n(Recall-Oriented LLM)"]
    EXT -->|"Quote & Schema Guardrail\n(Pydantic + Retry)"| GATE{"is_risky?"}
    GATE -->|"No (default)"| SAFE["Confirmed Safe\n(Critic Skipped)"]
    GATE -->|"Yes"| CRT["Stage 2: Critic\n(Precision-Oriented LLM)"]
    CRT -->|"Quote & Schema Guardrail\n(Pydantic + Retry)"| OUT["Structured Result\n(DocumentAnalysisResult)"]
    SAFE --> OUT
    OUT --> API
```

### Core Components

1. **Document Ingestion & Segmentation (`src/data/processing.py`)**
   - Accepts text-based PDF, DOCX, and UTF-8 TXT files, extracts `raw_text`, preserves exact end-exclusive character offsets, and segments text into `clauses` with deterministic `clause_id` values.
   - Preamble chunks (`kind == "preamble"`) are separated from substantive clauses so they provide document-level context without distorting clause-level classification metrics.

2. **Clause Aggregation & Deterministic Grounding (`src/analysis/document_utils.py`)**
   - Groups multi-part chunks sharing the same `clause_id` in `part_index` order so every logical clause is evaluated as a single unit.
   - Verifies LLM-produced `evidence_quote` strings deterministically against `raw_text` (exact match first, followed by whitespace-tolerant regex matching for PDF line breaks).
   - Computes both Python Unicode code-point offsets (`char_start`, `char_end`) and JavaScript UTF-16 code-unit offsets (`utf16_start`, `utf16_end`) so the Next.js interface can highlight risky passages accurately without relying on LLM-invented character indices.

3. **Two-Stage Analysis Pipeline (`src/analysis/two_stage.py`)**
   - **Stage 1 — Extractor (Recall-Oriented):** Inspects each aggregated clause alongside the target party `perspective` (e.g., *kiracı*, *müşteri*, *bilgiyi alan*), the document preamble, and the 12-category risk taxonomy. Its goal is to surface potential risk candidates with a verbatim `evidence_quote` and confidence score.
   - **Conditional Gating:** Clauses marked safe by Stage 1 are short-circuited as `confirmed_safe` by default to reduce token cost and latency. An `always_run_critic=True` flag is exposed for ablation experiments.
   - **Stage 2 — Critic (Precision-Oriented):** Critically audits every Stage 1 risk candidate against the original clause and perspective. It either rejects false positives (`rejected_false_positive`), confirms the risk (`confirmed`), or revises the category/quote (`revised`). For verified risks, it assigns a severity level (`low`, `medium`, `high`), writes a plain-Turkish explanation (`explanation_tr`), and proposes a balanced alternative clause (`safer_alternative_tr`).

4. **Structured LLM Client & Two-Layer Retry (`src/analysis/llm_client.py`, `src/analysis/schemas.py`)**
   - Enforces strict Pydantic v2 schemas (`ExtractorClauseOutput`, `CriticClauseOutput`, `DocumentAnalysisResult`) via OpenAI Structured Outputs (`beta.chat.completions.parse`).
   - Applies two independent retry mechanisms: exponential backoff for transient network/API errors (`RateLimitError`, timeouts, 5xx responses) and self-correction retries with error feedback whenever cross-field schema validation or verbatim quote grounding fails.

5. **Frontend Integration Bridge (`src/api.py`, `frontend/types/clauseguard.ts`, `frontend/lib/api.ts`)**
   - Exposes REST endpoints (`/api/analyze-file`, `/api/analyze-text`, `/api/analyze-demo/{dataset_id}`, `/api/demo-contracts`, `/api/categories`) with CORS configured for Next.js (`localhost:3000`).
   - Mirrors Pydantic models in a shared TypeScript contract (`frontend/types/clauseguard.ts`) and provides a grounded sample response (`examples/sample_analysis_response.json`) for parallel frontend development.

---

## 5. Implementation and Results - model component

### Schema Design and Validation Rules
All model inputs and outputs are typed with Pydantic v2 (`ConfigDict(extra="forbid")`) in `src/analysis/schemas.py`:
- **Taxonomy Enforcement:** `RiskCategory` restricts predictions to the 12 project-defined categories from `docs/annotation_guide.md` (`unilateral_change`, `unconditional_forfeiture`, `unlimited_liability`, `disproportionate_penalty`, `broad_ip_transfer`, `mandatory_disclosure_block`, `blanket_waiver`, `open_ended_payment`, `asymmetric_termination`, `unrestricted_access`, `overbroad_noncompete`, `unbounded_scope`).
- **Cross-Field Consistency Validators:** Model validators reject contradictory states such as `is_risky=True` with an empty `risk_categories` list, missing `evidence_quote`, `severity="none"`, or missing `explanation_tr`/`safer_alternative_tr`, as well as `is_risky=False` paired with `verdict="confirmed"`.
- **Contract Preservation:** Every `ClauseRiskResult` retains `document_id` and `clause_id` verbatim from `src/data/` so downstream evaluation scripts match predictions to gold labels without heuristics.

### Prompt Engineering Strategy
Prompts in `src/analysis/prompts.py` are constructed dynamically from `RISK_CATEGORY_DESCRIPTIONS` so the taxonomy has a single source of truth:
- **Perspective Conditioning:** Both stages explicitly condition on the user's selected party (`perspective`), recognizing that a clause advantageous to one party (e.g., landlord) can be high-risk for the counterparty (e.g., tenant).
- **Evidence Grounding:** Both stages instruct the model to copy `evidence_quote` verbatim from the clause. If `verify_and_locate_quote()` fails to locate the quote in `raw_text`, `StructuredLLMClient` appends `build_self_correction_prompt()` containing the exact validation error and retries (up to `max_validation_retries=2`).
- **Plain-Turkish Communication:** Stage 2 instructs the model to avoid legal jargon in `explanation_tr`, adopt an informational pre-review tone rather than formal legal advice, and draft a balanced, directly usable `safer_alternative_tr`.
- **Label Isolation:** No files from `data/labels/` or `data/demo_source.json` are ever loaded into prompts or retrieval context.

### Verification Completed (Unit Tests & Live Demo Smoke Test)
Seventeen automated unit tests were executed in the project virtual environment (`venv/bin/python -m unittest tests/test_analysis_schemas.py tests/test_two_stage.py tests/test_api.py -v`) and all 17 passed:
- `tests/test_analysis_schemas.py` (10 tests): verifies all 12 categories, valid/invalid Extractor and Critic schema states, preamble exclusion and clause grouping on `data/processed/kira_01.json`, exact and whitespace-tolerant quote grounding, hallucinated-quote rejection, UTF-16 offset conversion for supplementary Unicode characters, and JSON serialization.
- `tests/test_two_stage.py` (3 tests): verifies end-to-end two-stage execution on `kira_01.json` with a deterministic mock client (including `clause_id` preservation, Critic false-positive filtering count, and cost/token aggregation), confirms that an ungrounded quote triggers a self-correction retry, and checks Gemini free-tier defaults.
- `tests/test_api.py` (4 tests): verifies FastAPI `/health`, `/api/categories`, `/api/demo-contracts`, `/api/analyze-demo/kira_01`, `/api/analyze-text`, and `/api/analyze-file` (including unsupported file rejection).

**Live Gemini API Smoke Test (`kira_01.json`, perspective=`kiracı`, model=`gemini-3.5-flash-lite`):**
- Executed `venv/bin/python -m src.analysis.two_stage data/processed/kira_01.json --perspective kiracı --output work/kira_01_live.json`.
- Detected all **3/8** planted risky clauses (`Madde 3` → `unilateral_change`, `Madde 5` → `unconditional_forfeiture`, `Madde 7` → `unlimited_liability`) with `severity="high"`, **0 false positives** across the 5 safe clauses, and **3/3 `exact_raw` grounded quotes**.
- Telemetry: `11.90 s` total latency (`8` Extractor calls + `3` Critic calls), `12,006` total tokens (`10,488` prompt + `1,518` completion), `0` retries, `$0.00` estimated cost on Gemini free tier. Output saved as `examples/sample_analysis_response.json` for frontend integration.

### Results Table (Pending Live API & Evaluation Run)
> The table below is the planned comparison structure to be populated once `src/eval/run_eval.py` runs Methods A, B, and C against the human-reviewed evaluation set with live LLM calls.

| Method | Precision | Recall | F1 | FPR | Avg Latency (s) | Avg Cost ($/doc) | FP Filtered by Critic |
|---|---:|---:|---:|---:|---:|---:|---:|
| A — Single Prompt | *TBD* | *TBD* | *TBD* | *TBD* | *TBD* | *TBD* | N/A |
| B — Chunked + Checklist | *TBD* | *TBD* | *TBD* | *TBD* | *TBD* | *TBD* | N/A |
| C — Two-Stage (Extractor + Critic) | *TBD* | *TBD* | *TBD* | *TBD* | *TBD* | *TBD* | *TBD* |

---

## AI Usage Statement (Aleyna Kıran — Rows to Add to Team Table)

**Row (Model Pipeline & Schemas)**
- **Tool:** Antigravity (AI coding assistant).
- **What it was used for:** Drafting the Pydantic output schemas, two-stage Extractor + Critic pipeline (`two_stage.py`), prompt templates, two-layer retry client, FastAPI Next.js bridge, TypeScript contract, and unit tests.
- **Part of the project:** `src/analysis/`, `src/api.py`, `frontend/types/clauseguard.ts`, `frontend/lib/api.ts`, `tests/test_analysis_schemas.py`, `tests/test_two_stage.py`, `tests/test_api.py`.
- **Team member(s):** Aleyna Kıran.
- **How the output was checked:** 17 automated unit tests executed and passed in `venv`; live end-to-end Gemini API smoke test (`gemini-3.5-flash-lite`) executed on `data/processed/kira_01.json` (3/8 planted risks detected with `exact_raw` quotes, 0 false positives, 0 retries, 11.9 s). Full multi-document evaluation and team code review remain pending.

**Row (Report & Presentation Draft)**
- **Tool:** Antigravity (AI coding assistant).
- **What it was used for:** Structuring draft text for Report Sections 4 and 5 (model component) and presentation talking points based on the implemented codebase.
- **Part of the project:** `docs/model_report_and_presentation.md`.
- **Team member(s):** Aleyna Kıran.
- **How the output was checked:** Checked against implemented files and actual test counts; live evaluation numbers were explicitly left as TBD pending actual runs. Final wording review by the student remains pending.

---

## Presentation Notes — Explain the Technical Architecture & Two-Stage Pipeline (~2.5–3 min)

### Slide 1: End-to-End Technical Architecture (45 sec)
- **Visual:** Use the Mermaid flowchart from Section 4 (`Next.js UI → FastAPI → Data Processing → Two-Stage Pipeline → Highlighted JSON`).
- **Key talking points (TR/EN):**
  - Kullanıcı sözleşmeyi (PDF/DOCX/TXT) Next.js arayüzünden yükler ve kendi tarafını seçer (ör. *kiracı*).
  - Veri katmanı metni çıkarır, maddelere böler ve her maddeye sabit bir `clause_id` ile karakter ofsetleri verir; giriş kısmı (`preamble`) risk sınıflandırmasına karıştırılmaz, sadece bağlam olarak taşınır.
  - FastAPI köprüsü, Python analiz çıktısını hem Python hem de JavaScript UTF-16 ofsetleriyle döner; böylece arayüz riskli alıntıyı sözleşme üzerinde milimetrik olarak kırmızıyla işaretler.

### Slide 2: Why Two-Stage (Extractor + Critic)? (60 sec)
- **Visual:** Side-by-side box: **Stage 1 Extractor (High Recall)** → **Code Guardrail (Pydantic + Quote Check)** → **Stage 2 Critic (High Precision)**.
- **Key talking points:**
  - Tek promptla tüm sözleşmeyi analiz etmek (Yöntem A) uzun belgelerde madde atlamaya (düşük Recall) veya yanlış alarmlara (yüksek False Positive) yol açar.
  - Biz işi iki uzman role böldük:
    1. **Extractor (Aşama 1):** 12 risk kategorilik kontrol listesiyle potansiyel riskleri yüksek kapsama (Recall) ile yakalar ve maddeden birebir `evidence_quote` çeker.
    2. **Deterministik Guardrail & Retry:** Kodumuz alıntının gerçekten kaynak metinde geçip geçmediğini kontrol eder; model alıntı uydurursa veya Pydantic şemasını bozarsa hatayı geri besleyip otomatik retry yapar.
    3. **Critic (Aşama 2):** Sadece risk adayı maddeleri eleştirel gözle denetler; standart/dengeli maddeleri eler (False Positive düşer), gerçek riskler için sade Türkçe açıklama ve güvenli alternatif madde yazar.

### Slide 3: Concrete Walkthrough Example (`kira_01` — Madde 3 & Madde 6) (45 sec)
- **Riskli Madde Örneği (Madde 3 — Bedelin değiştirilmesi):**
  - *Kaynak:* "Kiraya veren, kira bedelini herhangi bir gerekçe göstermeden istediği tarihte ve istediği oranda tek taraflı artırabilir."
  - *Extractor:* `unilateral_change` olarak yakalar, birebir alıntıyı çıkarır.
  - *Critic (`confirmed`, `high`):* Sade Türkçe açıklama + *"Kira bedeli yılda bir kez, yasal TÜFE sınırını aşmamak üzere güncellenir"* şeklinde güvenli alternatif üretir.
- **False Positive Eleme Örneği (Madde 6 — Bildirim):**
  - Extractor standart bir yazılı bildirim maddesini şüpheli işaretlese bile Critic bunun karşılıklı ve dengeli olduğunu görüp `rejected_false_positive` ile eler; böylece kullanıcı gereksiz uyarıyla boğulmaz.
