"""English UI reference stays source-grounded and outside scored datasets."""
import json
import unittest
from pathlib import Path

from src.data.processing import normalize_text, process_document

ROOT = Path(__file__).resolve().parents[1]


class EnglishReferenceTests(unittest.TestCase):
    def test_pdf_upload_copy_preserves_source_text(self):
        folder = ROOT / "data/reference_contracts"
        source = (folder / "saas_en_01.txt").read_text(encoding="utf-8")
        parsed = process_document(folder / "saas_en_01.pdf", language="en")
        self.assertEqual(parsed["normalized_text"], normalize_text(source))
        self.assertEqual(sum(c["kind"] == "clause" for c in parsed["clauses"]), 5)

    def test_reference_has_english_text_and_valid_evidence_offsets(self):
        folder = ROOT / "data/reference_contracts"
        stored = json.loads((folder / "saas_en_01.json").read_text(encoding="utf-8"))
        parsed = process_document(folder / "saas_en_01.txt", language="en")
        self.assertEqual(stored["document_id"], parsed["document_id"])
        self.assertEqual(stored["clauses"], parsed["clauses"])
        self.assertEqual(stored["language"], "en")
        self.assertEqual(stored["perspective"], "Customer")
        clauses = [c for c in stored["clauses"] if c["kind"] == "clause"]
        self.assertEqual(len(clauses), 5)
        self.assertIn("cannot unilaterally", clauses[2]["text"])
        for clause in clauses:
            self.assertEqual(stored["raw_text"][clause["char_start"]:clause["char_end"]], clause["raw_text"])
        self.assertNotIn("is_risky", json.dumps(stored))

    def test_reference_does_not_enter_original_corpus_or_gold_labels(self):
        stored = json.loads((ROOT / "data/reference_contracts/saas_en_01.json").read_text(encoding="utf-8"))
        manifest = json.loads((ROOT / "data/demo_manifest.json").read_text(encoding="utf-8"))
        self.assertEqual(manifest["documents"], 6)
        self.assertNotIn(stored["dataset_id"], [x["dataset_id"] for x in manifest["catalog"]])
        for path in ["data/processed/demo_inputs.jsonl", "data/labels/demo_risk_draft.jsonl",
                     "data/labels/human_review_template.jsonl", "data/cuad/inputs.jsonl"]:
            self.assertNotIn(stored["document_id"], (ROOT / path).read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
