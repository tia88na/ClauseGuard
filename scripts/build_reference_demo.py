"""Regenerate the English UI reference JSON/PDF from its canonical TXT."""
import sys
from pathlib import Path
from xml.sax.saxutils import escape

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from src.data.processing import process_document
from src.data.cuad import save_json


def main():
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.platypus import Paragraph, SimpleDocTemplate

    folder = ROOT / "data/reference_contracts"
    document = process_document(folder / "saas_en_01.txt", language="en")
    document.update(dataset_id="saas_en_01", split="demo", contract_type="hizmet",
                    perspective="Customer", synthetic=True,
                    extractor_engine="precomputed_dataset")
    save_json(folder / "saas_en_01.json", document)
    body = ParagraphStyle("Body", fontName="Helvetica", fontSize=11, leading=16, spaceAfter=16)
    title = ParagraphStyle("Title", parent=body, fontName="Helvetica-Bold", fontSize=16, leading=22)
    blocks = document["raw_text"].split("\n\n")
    story = [Paragraph(escape(block).replace("\n", "<br/>"), title if i == 0 else body)
             for i, block in enumerate(blocks)]
    pdf = SimpleDocTemplate(str(folder / "saas_en_01.pdf"), pagesize=(612, 792),
                            rightMargin=48, leftMargin=48, topMargin=48, bottomMargin=48,
                            title="Enterprise Data Processing & SaaS Agreement",
                            author="ClauseGuard synthetic demo")
    pdf.build(story)
    print("Updated English reference JSON and PDF; benchmark data unchanged.")


if __name__ == "__main__":
    main()
