"""Rebuild synthetic TXT/PDF inputs and separate draft labels (no network/API)."""
import argparse
import hashlib
import json
import re
import sys
from pathlib import Path
from xml.sax.saxutils import escape

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from src.data.processing import process_document
from src.data.cuad import save_json, save_jsonl


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--font", help="Path to a Turkish-capable TrueType font, e.g. Arial.ttf")
    args = parser.parse_args()
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer
    font_candidates = [args.font, "C:/Windows/Fonts/arial.ttf",
                       "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
                       "/Library/Fonts/Arial.ttf"]
    font = next((Path(p) for p in font_candidates if p and Path(p).exists()), None)
    if font is None:
        parser.error("Pass --font with a TrueType font supporting Turkish.")
    pdfmetrics.registerFont(TTFont("DemoFont", str(font)))
    body = ParagraphStyle("Body", fontName="DemoFont", fontSize=10, leading=14, spaceAfter=9)
    title = ParagraphStyle("Title", parent=body, fontSize=16, leading=20, spaceAfter=14)
    source = json.loads((ROOT / "data/demo_source.json").read_text(encoding="utf-8"))
    model_inputs, labels, catalog, review = [], [], [], []
    for item in source:
        paragraphs = [item["title"], "Kurgusal eğitim örneği. Gerçek işlem için hazırlanmış sözleşme değildir."]
        paragraphs.extend(f"Madde {i} - {row[0]}\n{row[1]}" for i, row in enumerate(item["clauses"], 1))
        folder = ROOT / "data/demo_contracts"
        folder.mkdir(parents=True, exist_ok=True)
        txt_path = folder / (item["id"] + ".txt")
        # Explicit LF prevents platform-specific document IDs.
        txt_path.write_text("\n\n".join(paragraphs) + "\n", encoding="utf-8", newline="\n")
        pdf_path = folder / (item["id"] + ".pdf")
        doc = SimpleDocTemplate(str(pdf_path), pagesize=(612, 792), rightMargin=48,
                                leftMargin=48, topMargin=42, bottomMargin=42,
                                title=item["title"], author="ClauseGuard synthetic demo")
        story = [Paragraph(escape(paragraphs[0]), title)]
        story.extend(Paragraph(escape(p).replace("\n", "<br/>"), body) for p in paragraphs[1:])
        doc.build(story)
        parsed = process_document(txt_path, language="tr")
        parsed.update({"dataset_id": item["id"], "split": item["split"],
                       "contract_type": item["type"], "perspective": item["perspective"],
                       "synthetic": True})
        model_inputs.append(parsed)
        save_json(ROOT / "data/processed" / (item["id"] + ".json"), parsed)
        for chunk in parsed["clauses"]:
            if chunk["kind"] != "clause":
                continue
            number = int(re.search(r"\d+", chunk["heading"]).group())
            row = item["clauses"][number - 1]
            evidence_start = parsed["raw_text"].index(row[1], chunk["char_start"])
            record = {
                "schema_version": "1.0", "dataset_id": item["id"],
                "document_id": parsed["document_id"], "clause_id": chunk["clause_id"],
                "clause_number": number, "split": item["split"],
                "perspective": item["perspective"], "task": "synthetic_risk_detection",
                "is_risky": row[2] is not None, "risk_categories": [row[2]] if row[2] else [],
                "rationale_tr": row[3], "label_origin": "AI_authored_planted_example",
                "review_status": "needs_independent_human_review", "reviewed_by": [],
                "evidence": [{"start": evidence_start, "end": evidence_start + len(row[1]),
                              "text": row[1]}] if row[2] else [],
                "negative_meaning": "No targeted risk planted; not a legal safety certification.",
            }
            labels.append(record)
            review.append({"clause_id": chunk["clause_id"], "reviewer_1": None,
                           "reviewer_1_is_risky": None, "reviewer_2": None,
                           "reviewer_2_is_risky": None, "adjudicated_is_risky": None,
                           "adjudicated_categories": None, "notes": ""})
        catalog.append({"dataset_id": item["id"], "document_id": parsed["document_id"],
                        "split": item["split"], "type": item["type"], "perspective": item["perspective"],
                        "txt": str(txt_path.relative_to(ROOT)), "pdf": str(pdf_path.relative_to(ROOT)),
                        "txt_sha256": hashlib.sha256(txt_path.read_bytes()).hexdigest()})
    save_jsonl(ROOT / "data/processed/demo_inputs.jsonl", model_inputs)
    save_jsonl(ROOT / "data/labels/demo_risk_draft.jsonl", labels)
    save_jsonl(ROOT / "data/labels/human_review_template.jsonl", review)
    save_json(ROOT / "data/demo_manifest.json", {
        "documents": len(catalog), "labeled_clauses": len(labels),
        "planted_risky_clauses": sum(x["is_risky"] for x in labels),
        "non_target_risk_clauses": sum(not x["is_risky"] for x in labels),
        "human_reviewed": 0, "origin": "AI-generated synthetic examples for ClauseGuard",
        "license_note": "New synthetic text; no real private contract used.",
        "split_note": "demo/dev/test_candidate are whole documents. test_candidate is NOT an independent validated test set.",
        "evaluation_note": "TXT is canonical for clause IDs/offsets. PDF is an input-format demo, not a second independent sample.",
        "catalog": catalog,
    })
    print(f"Built {len(catalog)} synthetic contracts and {len(labels)} draft clause labels.")


if __name__ == "__main__":
    main()
