import json
import re
import tempfile
import unittest
from pathlib import Path

from src.data.processing import ExtractionError, normalize_text, process_document, process_text

ROOT = Path(__file__).resolve().parents[1]


class TextTests(unittest.TestCase):
    def test_turkish_negation_amount_preserved(self):
        self.assertEqual(normalize_text("  Kiracı\u00a0ödemek\n zorunda değildir.  1.250,50 TL "),
                         "Kiracı ödemek zorunda değildir. 1.250,50 TL")

    def test_heading_evidence_and_preamble(self):
        raw = "Sözleşme\n\nMADDE 1 - Ödeme\nÖdeme zorunlu değildir.\n\n2. Fesih\n30 gün.\n\n2.1 Alt madde\nEk koşul."
        result = process_text(raw)
        self.assertEqual(len(result["clauses"]), 4)
        self.assertEqual(result["clauses"][0]["kind"], "preamble")
        for chunk in result["clauses"]:
            self.assertEqual(chunk["raw_text"], raw[chunk["char_start"]:chunk["char_end"]])

    def test_chunk_limit_no_nonwhitespace_loss(self):
        raw = "Madde 1 - Uzun madde\n" + "Ödenmez; 1.200 TL. " * 150
        chunks = process_text(raw, max_chars=120)["clauses"]
        self.assertGreater(len(chunks), 1)
        self.assertEqual(len({c["clause_id"] for c in chunks}), 1)
        self.assertTrue(all(len(c["raw_text"]) <= 120 for c in chunks))
        self.assertEqual(re.sub(r"\s", "", raw), re.sub(r"\s", "", "".join(c["raw_text"] for c in chunks)))

    def test_single_long_word_terminates(self):
        chunks = process_text("A" * 701, max_chars=100)["clauses"]
        self.assertEqual(len(chunks), 8)
        self.assertEqual("".join(c["text"] for c in chunks), "A" * 701)

    def test_paragraph_fallback_explicit(self):
        out = process_text("Başlıksız paragraf.\n\nİkinci paragraf.")
        self.assertEqual(out["segmentation_strategy"], "paragraph_fallback")
        self.assertEqual(len(out["clauses"]), 2)
        self.assertTrue(out["warnings"])

    def test_deterministic_content_ids(self):
        a = process_text("Madde 1: Metin", source_name="a.txt")
        b = process_text("Madde 1: Metin", source_name="b.txt")
        self.assertEqual(a["document_id"], b["document_id"])
        self.assertNotEqual(a["document_id"], process_text("Madde 1: Başka")["document_id"])

    def test_invalid_input(self):
        with self.assertRaises(ExtractionError):
            process_text("  \n ")
        with self.assertRaises(ValueError):
            process_text("Metin", max_chars=0)


class FileTests(unittest.TestCase):
    def test_docx_table_order_and_unicode(self):
        from docx import Document
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "table.docx"
            doc = Document()
            doc.add_paragraph("Madde 1 - Önce")
            table = doc.add_table(rows=1, cols=2)
            table.cell(0, 0).text = "Türkçe ödeme"
            table.cell(0, 1).text = "ödenmez"
            doc.add_paragraph("Madde 2 - Sonra")
            doc.save(path)
            out = process_document(path)
            self.assertEqual(out["raw_text"], "Madde 1 - Önce\n\nTürkçe ödeme\n\nödenmez\n\nMadde 2 - Sonra")
            self.assertEqual(len(out["clauses"]), 2)

    def test_merged_table_not_duplicated(self):
        from docx import Document
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "merge.docx"
            doc = Document()
            t = doc.add_table(rows=2, cols=2)
            t.cell(0, 0).merge(t.cell(1, 0)).text = "Tek kayıt"
            doc.save(path)
            self.assertEqual(process_document(path)["raw_text"].count("Tek kayıt"), 1)

    def test_pdf_multpage_clause_has_both_pages(self):
        from reportlab.pdfgen.canvas import Canvas
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "multi.pdf"
            c = Canvas(str(path))
            c.drawString(50, 750, "Madde 1 - Baslangic")
            c.showPage()
            c.drawString(50, 750, "Ayni maddenin devami.")
            c.save()
            out = process_document(path)
            self.assertEqual(out["clauses"][0]["pages"], [1, 2])

    def test_mixed_text_and_blank_pdf_rejected(self):
        from reportlab.pdfgen.canvas import Canvas
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "mixed.pdf"
            c = Canvas(str(path))
            c.drawString(50, 750, "Readable page")
            c.showPage()
            c.showPage()
            c.save()
            with self.assertRaisesRegex(ExtractionError, "Metinsiz"):
                process_document(path)

    def test_encrypted_pdf_rejected(self):
        from pypdf import PdfWriter
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "encrypted.pdf"
            writer = PdfWriter()
            writer.add_blank_page(612, 792)
            writer.encrypt("secret")
            writer.write(path)
            with self.assertRaisesRegex(ExtractionError, "Şifreli"):
                process_document(path)

    def test_unsupported_file_rejected(self):
        with self.assertRaises(ExtractionError):
            process_document("file.exe")


class DatasetTests(unittest.TestCase):
    def test_demo_labels_match_exact_evidence(self):
        docs = {x["document_id"]: x for x in map(json.loads, (ROOT / "data/processed/demo_inputs.jsonl").read_text(encoding="utf-8").splitlines())}
        labels = list(map(json.loads, (ROOT / "data/labels/demo_risk_draft.jsonl").read_text(encoding="utf-8").splitlines()))
        self.assertEqual(len(labels), 48)
        self.assertEqual(sum(x["is_risky"] for x in labels), 18)
        self.assertEqual(len({x["clause_id"] for x in labels}), 48)
        for label in labels:
            doc = docs[label["document_id"]]
            self.assertEqual(label["split"], doc["split"])
            self.assertIn(label["clause_id"], {c["clause_id"] for c in doc["clauses"]})
            self.assertEqual(label["review_status"], "needs_independent_human_review")
            for span in label["evidence"]:
                self.assertEqual(doc["raw_text"][span["start"]:span["end"]], span["text"])

    def test_no_label_fields_in_model_inputs(self):
        def check(obj):
            if isinstance(obj, dict):
                self.assertFalse({"is_risky", "risk_categories", "rationale_tr", "answers"} & obj.keys())
                for value in obj.values():
                    check(value)
            elif isinstance(obj, list):
                for value in obj:
                    check(value)
        for path in [ROOT / "data/processed/demo_inputs.jsonl", ROOT / "data/cuad/inputs.jsonl"]:
            for line in path.read_text(encoding="utf-8").splitlines():
                check(json.loads(line))

    def test_pdf_demo_preserves_all_clauses(self):
        source = json.loads((ROOT / "data/demo_source.json").read_text(encoding="utf-8"))
        for doc in source:
            out = process_document(ROOT / "data/demo_contracts" / (doc["id"] + ".pdf"))
            self.assertEqual(sum(c["kind"] == "clause" for c in out["clauses"]), 8)
            for row in doc["clauses"]:
                self.assertIn(normalize_text(row[1]), out["normalized_text"])

    def test_cuad_offsets_split_and_no_invented_risk(self):
        contexts = list(map(json.loads, (ROOT / "data/cuad/inputs.jsonl").read_text(encoding="utf-8").splitlines()))
        by_id = {x["context_id"]: x for x in contexts}
        gold = list(map(json.loads, (ROOT / "data/cuad/gold_qa.jsonl").read_text(encoding="utf-8").splitlines()))
        self.assertEqual(len(contexts), 20)
        self.assertEqual(len(gold), 820)
        self.assertEqual(sum(x["split"] == "dev" for x in contexts), 12)
        self.assertEqual(sum(x["split"] == "test" for x in contexts), 8)
        self.assertEqual(len({x["raw_text"] for x in contexts}), 20)
        self.assertEqual(len({x["qa_id"] for x in gold}), 820)
        for row in gold:
            context = by_id[row["context_id"]]
            self.assertIsNone(row["risk_label"])
            self.assertEqual(row["split"], context["split"])
            self.assertEqual(row["is_impossible"], not row["answers"])
            for answer in row["answers"]:
                self.assertEqual(context["raw_text"][answer["start"]:answer["end"]], answer["text"])


if __name__ == "__main__":
    unittest.main()
