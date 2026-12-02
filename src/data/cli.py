import argparse
import json
import sys
from .processing import process_document
from .cuad import convert_cuad, save_json


def main():
    # PowerShell/redirected output may otherwise encode Turkish text in a legacy code page.
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description="ClauseGuard veri hazırlama; API anahtarı gerekmez.")
    sub = parser.add_subparsers(dest="command", required=True)
    process = sub.add_parser("process", help="PDF/DOCX/TXT -> JSON")
    process.add_argument("input")
    process.add_argument("--output", required=True)
    process.add_argument("--language", default="unknown", choices=["tr", "en", "unknown"])
    process.add_argument("--max-chars", type=int, default=2000)
    cuad = sub.add_parser("cuad", help="Resmi CUAD ZIP -> alt küme + QA etiketleri")
    cuad.add_argument("zip_path")
    cuad.add_argument("--output-dir", required=True)
    cuad.add_argument("--dev-count", type=int, default=12)
    cuad.add_argument("--test-count", type=int, default=8)
    cuad.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()
    try:
        if args.command == "process":
            result = process_document(args.input, language=args.language, max_chars=args.max_chars)
            save_json(args.output, result)
            print(json.dumps({"document_id": result["document_id"], "chunks": len(result["clauses"]),
                              "warnings": result["warnings"]}, ensure_ascii=False, indent=2))
        else:
            result = convert_cuad(args.zip_path, args.output_dir, dev_count=args.dev_count,
                                  test_count=args.test_count, seed=args.seed)
            print(json.dumps({k: result[k] for k in ["documents", "qa_records", "answer_spans"]}, indent=2))
    except (ValueError, OSError) as exc:
        parser.exit(2, f"Veri işleme hatası: {exc}\n")
