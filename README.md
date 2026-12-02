# ClauseGuard

An LLM-powered contract risk analyzer. Upload a rental agreement, NDA or
service contract and ClauseGuard detects risky clauses, explains each risk
in plain language and proposes a safer alternative wording, with the source
clause highlighted.

SWE015 - Introduction to Large Language Models, Final Project.

## Features

- Clause-level risk detection with evidence (the exact source clause)
- Plain-language explanation and a safer alternative for each risky clause
- Three comparable analysis methods shown side by side
- Latency and cost reported per contract

## Methods Compared

| Method | Description |
|---|---|
| A - Single prompt | The whole contract is sent to the model in one prompt |
| B - Chunked + checklist | Clause-level chunking guided by a risk checklist |
| C - Extractor + Critic | Two-stage pipeline: extraction, then verification |

## Setup

```bash
git clone https://github.com/tia88na/ClauseGuard.git
cd ClauseGuard
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env            # then add your API key to .env
```

## Run

The data component below is implemented. The Streamlit application and evaluation
entry points in this project scaffold are planned integration targets and are
not included in the data contribution yet.

```bash
streamlit run app/app.py
```

## Evaluation

```bash
python -m src.eval.run_eval --method all
```

## Project Structure

```
ClauseGuard/
├── app/                 # Streamlit interface
├── src/
│   ├── data/            # Parsing, clause segmentation, dataset preparation
│   ├── analysis/        # Baseline and two-stage analysis pipelines
│   ├── eval/            # Metrics, evaluation runner
│   └── pipeline.py      # End-to-end orchestration
├── data/                # Dataset subset and Turkish demo contracts
├── tests/               # pytest regression tests
├── requirements.txt
└── .env.example
```

## Data component

The data component extracts PDF/DOCX/TXT text, segments clauses, and retains
source offsets. It includes a reproducible CUAD subset, synthetic Turkish demo
contracts, separate draft labels, and 17 automated data tests. No LLM API call
is made by these commands.

Install only the data dependencies and process a sample contract:

```bash
pip install -r requirements-data.txt
python data.py process data/demo_contracts/kira_01.pdf --output work/kira_01.json --language tr
```

Run the data tests:

```bash
pip install -r requirements-dev.txt
python -m unittest discover -s tests -v
```

Integrate from Python using `from data import process_document`. Preserve
`clause_id` in model outputs and aggregate parts sharing the same clause ID.
See [data setup and inventory](docs/data_setup.md),
[integration contract](docs/handoff.md),
[annotation guide](docs/annotation_guide.md), and
[literature/data report draft](docs/report_sections.md).

CUAD annotations identify clause categories and answer spans, **not risky/safe
labels**. The Turkish risk labels are AI-authored drafts requiring independent
human review. Keep label files and `data/demo_source.json` out of model prompts
and retrieval indexes. Model quality and cost have not been measured by this
data contribution. Dataset attribution and licensing are documented in
[DATA_LICENSE.md](DATA_LICENSE.md).

## Team

| Role | Responsibility |
|---|---|
| Team Leader / Integration | Pipeline integration, repository, architecture |
| Data Engineer / Research & Literature | Dataset, parsing, clause segmentation, literature |
| AI / LLM Engineer | Extractor + Critic pipeline, prompts, output schema |
| Frontend / UI Developer | Streamlit interface, demo |
| Evaluation & Testing | Baselines, metrics, results |

## Note

API keys are never committed. `.env` is listed in `.gitignore`.
