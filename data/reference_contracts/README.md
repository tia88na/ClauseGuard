# English demonstration agreement

`saas_en_01.txt` is the synthetic English SaaS text previously available only
from the upload dialog's "Load Enterprise SaaS MSA (English)" button.
`saas_en_01.json` is its processed Schema v1.0 representation. The text was
promoted to the main portfolio, Audit Studio selector and sample picker so
reviewers can open an English contract directly. The paste button uses the same
reference text.

`saas_en_01.pdf` contains the same English text for testing the file-upload
path. It is not an additional independent example; PDF extraction can produce
different raw offsets and document IDs from the canonical TXT.

The contract contains five articles and is reviewed from the Customer's
perspective. It is a fictional demonstration, not an additional CUAD record,
training example, reviewed risk annotation or final-test example. It is covered
by the repository's MIT license.

The existing six-contract Turkish corpus, its 48 labels, CUAD records, review
workbench and measured benchmark files are unchanged. This example has no gold
risk labels and must not be added to measured accuracy/F1 results without
independent annotation and a separate evaluation run.

The existing English heuristic simulation handles this input in Simulation
Mode. Live modes pass the English source text to the configured model. The
FastAPI bridge uses `/api/analyze-text` for this reference; it does not need to
be added to the six-ID `/api/analyze-demo` list.

To regenerate JSON and PDF after editing the TXT, install `requirements-dev.txt`
and run from the repository root:

```bash
python scripts/build_reference_demo.py
```
