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
