# Data component setup and inventory

Run all commands from the repository root. Python 3.10 or later is required
for this component. Full application dependencies are maintained separately in
`requirements.txt`; the commands below install only the data component.

## Windows PowerShell

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-data.txt
.\.venv\Scripts\python.exe data.py process data/demo_contracts/kira_01.pdf --output work/kira_01.json --language tr
```

The result contains nine chunks: a preamble and eight clauses. It contains no
risk predictions. For another input, replace the PDF path with a PDF, DOCX or
UTF-8 TXT path. On Linux/macOS, use `python3 -m venv .venv` and
`.venv/bin/python` for subsequent commands.

## Files to use

- `data.py`: CLI and public Python entry point.
- `src/data/processing.py`: extraction, normalization, segmentation and offsets.
- `src/data/cuad.py`: reproducible conversion of the official CUAD archive.
- `data/cuad/inputs.jsonl`: 20 English document contexts, 12 dev and 8 official-test documents.
- `data/cuad/gold_qa.jsonl`: 820 QA records, 386 answer spans and 592 unanswerable records; no risk decisions.
- `data/demo_contracts/`: six synthetic Turkish contracts, each in PDF/TXT.
- `data/processed/kira_01.json`: ready-to-use integration sample, produced from canonical TXT.
- `data/processed/demo_inputs.jsonl`: all six processed demo documents.
- `data/labels/demo_risk_draft.jsonl`: 48 draft labels, including 18 planted risk candidates.
- `data/labels/human_review_template.jsonl`: independent review/adjudication fields.
- `examples/consume_data.py`: how to group clause parts for model integration.

JSONL means one JSON object per line. Model inputs and expected labels are
separate. Do not expose labels or the labelled generation source
`data/demo_source.json` to the model. Evaluation on CUAD extraction and Turkish
risk detection must be reported separately.

## Tests and reproducibility

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

`python scripts/verify_pack.py` also records the actual local test result and
dataset counts in `docs/verification.json`. These are component tests, not LLM
Precision/Recall/F1 or end-to-end UI tests.

Ready-to-use data is committed, so first use does not require downloading CUAD.
To reproduce the subset and synthetic fixtures:

```powershell
.\.venv\Scripts\python.exe scripts/download_cuad.py
.\.venv\Scripts\python.exe data.py cuad data/raw/cuad_data.zip --output-dir data/cuad
.\.venv\Scripts\python.exe scripts/build_demo.py
```

The downloader verifies the reviewed archive checksum. The subset is selected
at document level using seed 42, retaining the official test membership.
Synthetic PDF regeneration requires a Turkish-capable TrueType font; Arial and
DejaVuSans are searched automatically, or pass `--font path/to/font.ttf`.
Regeneration replaces draft labels; keep completed human reviews separately.

## Limits and handoff

No OCR is implemented. Empty-text PDF pages and encrypted PDFs are rejected;
image text on mixed pages may still be missed. Complex layouts, Word automatic
numbering, headers/footers, text boxes and tracked changes require further
handling. Clause boundaries are heuristic. Long clauses share a parent ID
across chunks; retain context and aggregate them before scoring.

Offsets are Python Unicode character indices into extracted raw text, not PDF
coordinates or offsets into normalized text. PDF/TXT copies are one example,
but extraction differences can produce different IDs. Draft Turkish labels use
the canonical TXT-derived IDs, not the independently processed PDF IDs.

The Turkish set has two demo, two dev and two test_candidate documents. The
last group is not an independently validated final test set. Human review and
an independent final evaluation collection remain pending. Literature and AI
usage drafts are in `report_sections.md`; integration details are in `handoff.md`.
