# ClauseGuard

An LLM-powered contract risk analyzer. Upload a rental agreement, NDA or
service contract and ClauseGuard detects risky clauses, explains each risk in
plain language and proposes a safer alternative wording, with the source clause
highlighted.

SWE015 - Introduction to Large Language Models, Final Project.

## Architecture

![ClauseGuard technical architecture](docs/architecture.png)

Steps 1-8 run locally; the model call in step 5 is the only external dependency.
Offline evaluation (step 9) is a batch job, not part of the request path.

## Methods Compared

All three methods use the same model, the same clause identifiers and the same
party perspective, so the comparison isolates the method rather than the model.

| Method | Description | Model calls |
|---|---|---|
| A - Single prompt | The whole contract is sent in one prompt | 1 per contract |
| B - Chunked + checklist | Clause by clause, guided by a risk checklist | 1 per clause |
| C - Extractor + Critic | Extract candidates, then verify and revise them | 2 per clause |

## Model

| | |
|---|---|
| Model | Gemini 3.5 Flash-Lite (`gemini-3.5-flash-lite`) |
| Provider | Google, commercial API |
| Client | `google-genai` 3.6.1 |
| Tier | Free tier, daily request cap |
| Precision | Weights and numeric precision are not disclosed by the provider |

The API key is read from `.env` and is never committed. Contract text is sent to
the provider during analysis; label files are never placed in a prompt.

## Status

| Component | State |
|---|---|
| Data layer (`data.py`, `src/data/`) | Implemented |
| Datasets (`data/`) | Committed and ready to use (6 contracts / 48 clauses / 18 planted risks + 20 CUAD contexts) |
| Orchestration & API (`src/pipeline.py`, `src/api.py`) | Implemented (FastAPI bridge exposing Methods A, B, C) |
| Output schema (`src/schemas.py`, `src/analysis/schemas.py`) | Implemented |
| Analysis methods (`src/analysis/`) | Implemented: Method A (`single_prompt.py`), Method B (`chunked_checklist.py`), Method C (`two_stage.py`) |
| Interface (`frontend/`) | Implemented (Next.js 16 + TypeScript + Tailwind CSS v4) |
| Evaluation runner (`src/eval/run_eval.py`) | Implemented (Precision/Recall/F1, paid-tier token cost & R7 ROI breakdown) |
| Automated tests (`tests/`) | 39 automated tests passing (`pytest`) |

Live model quality and cost numbers are only produced when `src/eval/run_eval.py` is executed with a valid API key in `.env`.

## Setup

```bash
git clone https://github.com/tia88na/ClauseGuard.git
cd ClauseGuard
cp .env.example .env             # then add your own GOOGLE_API_KEY / GEMINI_API_KEY to .env
```

Get a free key at https://aistudio.google.com and put it in `.env`:

```
GOOGLE_API_KEY=your_key
MODEL_NAME=gemini-3.5-flash-lite
```

## Run (Single Command)

Start both the FastAPI backend (`http://localhost:8000`) and the Next.js frontend (`http://localhost:3000`) with a single command (automatically installs `.venv` and `frontend/node_modules` on first run):

```bash
# macOS / Linux
./run.sh

# Windows
run.bat
```

Run the full A/B/C offline evaluation benchmark across all 6 contracts (48 clauses, 18 planted risks) with R6 accuracy and R7 cost/ROI metrics:

```bash
PYTHONPATH=. .venv/bin/python -m src.eval.run_eval --output data/eval_results.json --markdown-out docs/eval_report.md
```

Run all automated tests:

```bash
pip install -r requirements-dev.txt
PYTHONPATH=. .venv/bin/pytest -v
```

## Project Structure

```
ClauseGuard/
├── app/                      # Streamlit interface (planned)
├── data/
│   ├── cuad/                 # CUAD subset: 20 contexts, 820 QA records
│   ├── demo_contracts/       # 6 synthetic Turkish contracts (PDF + TXT)
│   ├── processed/            # processed demo documents
│   └── labels/               # draft risk labels and review template
├── docs/                     # architecture diagram and component documentation
├── examples/
│   └── consume_data.py       # how to group clause parts for model integration
├── scripts/                  # CUAD download, demo build, pack verification
├── src/
│   ├── data/                 # extraction, normalization, segmentation, CUAD conversion
│   ├── analysis/             # three analysis methods (planned)
│   ├── eval/                 # metrics and evaluation runner (planned)
│   ├── pipeline.py           # end-to-end orchestration
│   └── schemas.py            # shared Pydantic output schema
├── tests/                    # data component tests
├── data.py                   # data component entry point and CLI
├── requirements.txt          # full application
├── requirements-data.txt     # data component only
├── requirements-dev.txt      # data tests
└── .env.example
```

## Data

The data component reads text-based PDF, DOCX and UTF-8 TXT files, preserves the
extracted raw text, and records end-exclusive character offsets for every chunk.
Clause segmentation looks for article/section headings and falls back to
paragraphs, marking the fallback in `warnings`. OCR is not implemented, so
image-only PDFs are rejected.

- `data/cuad/` - 20 complete contract contexts selected deterministically with
  seed 42, converted to 820 QA records across 41 categories. CUAD annotations
  identify clause categories and answer spans, **not risky/safe labels**.
- `data/demo_contracts/` - six synthetic Turkish contracts (rental, NDA,
  service), each as PDF and TXT. A PDF/TXT pair is one contract, not two
  examples.
- `data/labels/` - 48 draft clause labels including 18 planted risk candidates.
  These are AI-authored drafts and require independent human review before final
  evaluation.

Keep label files and `data/demo_source.json` out of model prompts. Integrate
from Python with `from data import process_document`, preserve `clause_id` in
model output, and aggregate parts that share the same clause identifier.

See [data setup and inventory](docs/data_setup.md),
[integration contract](docs/handoff.md),
[annotation guide](docs/annotation_guide.md) and
[literature and data report draft](docs/report_sections.md).

Dataset attribution and licensing are documented in
[DATA_LICENSE.md](DATA_LICENSE.md).

## Team

| Role | Technical component |
|---|---|
| Team Leader / Project Manager | Pipeline integration, output schema, repository, architecture diagram |
| Data Engineer | Extraction, clause segmentation, datasets, literature review |
| Model / Retrieval Engineer | Extractor + Critic pipeline, prompts, schema validation and retry |
| Frontend / UI Developer | Streamlit interface, clause highlighting, demo |
| Evaluation & Testing | Baseline methods, metrics, latency and cost measurement |

## Note

API keys are never committed. `.env` is listed in `.gitignore`; only
`.env.example` is tracked.
