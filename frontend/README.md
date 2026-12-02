# ClauseGuard — Next.js Enterprise Frontend

Enterprise contract risk auditing web application built with Next.js 16 (App Router), TypeScript, Tailwind CSS v4, and Framer Motion.

## Features

- **Executive Overview**: Portfolio showcase across English reference agreements and the canonical 6-contract Turkish corpus.
- **Contract Audit Studio**: Synchronized dual-pane source document reader with exact Python Unicode code-point highlighting (`raw_text[char_start:char_end]`), inline Redline Diff counter-proposals, counsel disposition tracking (`Accept` / `Escalate` / `Dismiss`), and JSON / Markdown Memo / Print PDF export.
- **Pipeline Benchmark (A / B / C)**: Side-by-side comparison of Single Prompt (A), Chunked + Checklist (B), and Extractor + Critic (C) pipelines with latency, token footprint, cost per 1,000 agreements, and clause consensus matrix.
- **Corpus, CUAD Explorer & Blind Human Review**: Live inspection of the 12-category risk taxonomy, 20-document CUAD SEC subset (`risk_label: null`), automated data verification ledger, and blind dual-reviewer adjudication console exporting `demo_risk_reviewed.jsonl`.
- **Hybrid Processing & Analysis**: Integrates with the repository's `data.py` CLI when Python dependencies are installed (with a Schema v1.0 TypeScript + `unpdf`/`mammoth` fallback) and runs in zero-cost Simulation Mode out of the box, with live OpenAI API (`OPENAI_API_KEY` or session modal) and external Python pipeline proxy (`CLAUSEGUARD_API_URL`) support.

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
