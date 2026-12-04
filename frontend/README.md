# ClauseGuard — Next.js Enterprise Frontend

Enterprise contract risk auditing web application built with Next.js 16 (App Router), TypeScript, Tailwind CSS v4, and Framer Motion.

## Features

- **Executive Overview**: Portfolio showcase with a selectable **Enterprise SaaS Agreement (English Demo · saas_en_01)** alongside the canonical 6-contract Turkish corpus. The same English reference is available in the Audit Studio selector and upload sample picker; source text and metadata live in `data/reference_contracts/`. It is demo-only and does not change benchmark counts or scores.
- **Contract Audit Studio**: Synchronized dual-pane source document reader with exact Python Unicode code-point highlighting (`raw_text[char_start:char_end]`), inline Redline Diff counter-proposals, counsel disposition tracking (`Accept` / `Escalate` / `Dismiss`), and JSON / Markdown Memo / Print PDF export.
- **Pipeline Benchmark (A / B / C)**: Side-by-side comparison of Single Prompt (A), Chunked + Checklist (B), and Extractor + Critic (C) pipelines with latency, token footprint, cost per 1,000 agreements, and clause consensus matrix.
- **Corpus, CUAD Explorer & Blind Human Review**: Live inspection of the 12-category risk taxonomy, 20-document CUAD SEC subset (`risk_label: null`), automated data verification ledger, and blind dual-reviewer adjudication console exporting `demo_risk_reviewed.jsonl`.
- **Full Backend & Gemini Integration**:
  - Automatically detects and connects to the Python FastAPI bridge (`uvicorn src.api:app --reload --port 8000`) via `GET /health`, `POST /api/analyze-demo/{dataset_id}`, and `POST /api/analyze-text` (or custom `CLAUSEGUARD_API_URL` / `NEXT_PUBLIC_API_URL`).
  - Automatically inherits root `.env` credentials (`GOOGLE_API_KEY` / `GEMINI_API_KEY`, `MODEL_NAME=gemini-3.5-flash-lite`, or optional `OPENAI_API_KEY`) for direct live LLM execution when FastAPI is not running.
  - Integrates with `data.py process` when Python dependencies are installed (with a Schema v1.0 TypeScript + `unpdf`/`mammoth` fallback) and runs in zero-cost Simulation Mode out of the box.

## Getting Started

```bash
cd frontend
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Production Build

```bash
cd frontend
npm run lint
npm run build
npm run start
```
