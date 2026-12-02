# ClauseGuard

An LLM-powered contract risk analyzer. Upload a rental agreement, NDA or
service contract, choose which party you are, and ClauseGuard detects risky
clauses, explains each risk in plain Turkish and proposes a safer alternative
wording, with the source clause highlighted in the document.

SWE015 - Introduction to Large Language Models, Final Project.

## Architecture

![ClauseGuard technical architecture](docs/architecture.png)

Steps 1-9 run locally across two servers: the Next.js interface on port 3000
and the FastAPI service on port 8000. The model call in step 6 is the only
external dependency.

## Methods Compared

All three methods are intended to use the same model, the same clause
identifiers and the same party perspective, so the comparison isolates the
method rather than the model.

| Method | Description | Model calls | State |
|---|---|---|---|
| A - Single prompt | The whole contract is sent in one prompt | 1 per contract | Not implemented in Python yet |
| B - Chunked + checklist | Clause by clause, guided by a risk checklist | 1 per clause | Not implemented in Python yet |
| C - Extractor + Critic | Stage 1 finds candidates, Stage 2 verifies and rewrites | 1-2 per clause | Implemented, selected approach |

## Model

| | |
|---|---|
| Model | Gemini 3.5 Flash-Lite |
| Provider | Google, commercial API, free tier |
| Client | `openai` 1.57.0 against Google's OpenAI-compatible endpoint |
| Precision | Weights and numeric precision are not disclosed by the provider |

The API key is read from `.env` and is never committed. Contract text is sent
to the provider during analysis; label files are never placed in a prompt.

## Status

| Component | State |
|---|---|
| Data layer (`data.py`, `src/data/`) | Implemented |
| Datasets (`data/`) | Committed and ready to use |
| Orchestration and shared contract (`src/pipeline.py`, `src/schemas.py`) | Implemented |
| Two-stage analysis, Method C (`src/analysis/`) | Implemented |
| FastAPI service (`src/api.py`) | Implemented |
| Next.js interface (`frontend/`) | Implemented |
| Baseline methods A and B (`src/analysis/single_prompt.py`, `chunked_checklist.py`) | Implemented |
| Evaluation runner (`src/eval/run_eval.py`) | Implemented |
| Automated tests (`tests/`) | 39 tests, all passing |

## Measured so far

One contract, one perspective. These are the only measured results at this
point; the full test set has not been run.

| Contract | Clauses | Planted risks | Detected | False positives | Quotes grounded | End to end |
|---|---|---|---|---|---|---|
| `kira_01` (tenant) | 8 | 3 | 3 | 0 | 100% | 11.9 s |

Precision, recall, F1 and cost across all six Turkish contracts and the three
methods are still to be measured.

## Setup

```bash
git clone https://github.com/tia88na/ClauseGuard.git
cd ClauseGuard
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env             # then add your own key to .env
```

Get a free key at https://aistudio.google.com and put it in `.env`:

```
LLM_PROVIDER=gemini
GOOGLE_API_KEY=your_key
GEMINI_API_KEY=your_key
MODEL_NAME=gemini-3.5-flash-lite
```

## Run

Two servers are needed. Start the backend first and leave it running:

```bash
python -m uvicorn src.api:app --port 8000
```

Then, in a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:3000 and pick a contract, or upload your own.
The FastAPI documentation is at http://localhost:8000/docs.

**Check the badge before trusting a number.** When the backend is reachable the
result is labelled `FastAPI Live`. If it is not, the interface falls back to a
simulated result labelled `Simulation`, which produces different numbers.
Only `FastAPI Live` output may be used in the report, the presentation or the
video.

## Data component

The data component works on its own and makes no model call:

```bash
pip install -r requirements-data.txt
python data.py process data/demo_contracts/kira_01.pdf --output work/kira_01.json --language tr
```

The result contains nine chunks for that contract: one preamble and eight
clauses, with character offsets and no risk predictions.

Run the tests:

```bash
pip install -r requirements-dev.txt
python -m unittest discover -s tests -v
```

## Project Structure

```
ClauseGuard/
├── frontend/                 # Next.js interface
│   └── src/
│       ├── app/api/          # route handlers
│       ├── components/       # audit studio, risk cards, document viewer
│       └── lib/server/       # FastAPI bridge, document processing
├── data/
│   ├── cuad/                 # CUAD subset: 20 contexts, 820 QA records
│   ├── demo_contracts/       # 6 synthetic Turkish contracts (PDF + TXT)
│   ├── processed/            # processed demo documents
│   └── labels/               # draft risk labels and review template
├── docs/                     # architecture diagram and component documentation
├── examples/                 # integration example and sample response
├── scripts/                  # CUAD download, demo build, pack verification
├── src/
│   ├── analysis/             # methods A/B/C, prompts, LLM client, schemas
│   ├── data/                 # extraction, segmentation, CUAD conversion
│   ├── eval/                 # metrics, R7 ROI and evaluation runner
│   ├── api.py                # FastAPI service
│   ├── pipeline.py           # orchestration and analyzer registry
│   └── schemas.py            # shared output contract
├── tests/                    # 39 automated tests
├── data.py                   # data component entry point and CLI
├── requirements.txt          # full application
├── requirements-data.txt     # data component only
├── requirements-dev.txt      # data tests
└── .env.example
```

## Data

The data component reads text-based PDF, DOCX and UTF-8 TXT files, preserves
the extracted raw text, and records end-exclusive character offsets for every
chunk. Clause segmentation looks for article headings and falls back to
paragraphs, marking the fallback in `warnings`. OCR is not implemented, so
image-only PDFs are rejected.

- `data/cuad/` - 20 complete contract contexts selected deterministically with
  seed 42, converted to 820 QA records across 41 categories. CUAD annotations
  identify clause categories and answer spans, **not risky/safe labels**.
- `data/demo_contracts/` - six synthetic Turkish contracts (rental, NDA,
  service), each as PDF and TXT. A PDF/TXT pair is one contract, not two
  examples.
- `data/labels/` - 48 draft clause labels including 18 planted risk
  candidates. These are AI-authored drafts and require independent human
  review before final evaluation.

Keep label files and `data/demo_source.json` out of model prompts. Integrate
from Python with `from data import process_document`, preserve `clause_id` in
model output, and aggregate parts that share the same clause identifier.

See [data setup and inventory](docs/data_setup.md),
[integration contract](docs/handoff.md),
[annotation guide](docs/annotation_guide.md),
[frontend handoff](docs/frontend_handoff.md) and the
[literature and data report draft](docs/report_sections.md).

Dataset attribution and licensing are documented in
[DATA_LICENSE.md](DATA_LICENSE.md).

## Team

| Role | Technical component |
|---|---|
| Team Leader / Project Manager | Orchestration, shared output schema, repository, architecture |
| Data Engineer | Extraction, clause segmentation, datasets, literature review |
| Model / Retrieval Engineer | Two-stage pipeline, prompts, schema validation, FastAPI service |
| Frontend / UI Developer | Next.js interface, clause highlighting, demo |
| Evaluation & Testing | Baseline methods A and B, metrics, latency and cost measurement |

## Note

API keys are never committed. `.env` is listed in `.gitignore`; only
`.env.example` is tracked.
