"""Integration example: feed clause groups to your teammate's model function."""
import sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from data import process_document

document = process_document(ROOT / "data/demo_contracts/kira_01.pdf", language="tr")
groups = {}
for part in document["clauses"]:
    if part["kind"] == "preamble":
        continue
    groups.setdefault(part["clause_id"], []).append(part)
for clause_id, parts in groups.items():
    text = " ".join(p["text"] for p in parts)
    print(clause_id, text[:100])
    # analysis = analyze_clause(text=text, perspective="kiracı", document_context=document["normalized_text"])
    # Model results must retain clause_id; do not load data/labels into the model prompt.
