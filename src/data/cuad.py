"""Reproducible CUAD subset; preserves extractive QA labels, never invents risk labels."""
from __future__ import annotations

import hashlib
import json
import zipfile
from pathlib import Path

SOURCE_URL = "https://raw.githubusercontent.com/The-Atticus-Project/cuad/main/data.zip"
EXPECTED_ZIP_SHA256 = "f8161d18bea4e9c05e78fa6dda61c19c846fb8087ea969c172753bc2f45b999a"


def save_json(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def save_jsonl(path, rows):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("".join(json.dumps(x, ensure_ascii=False) + "\n" for x in rows), encoding="utf-8")


def convert_cuad(zip_path, out_dir, *, dev_count=12, test_count=8, seed=42):
    if dev_count < 0 or test_count < 0 or dev_count + test_count == 0:
        raise ValueError("Choose non-negative counts with at least one document")
    zip_path, out_dir = Path(zip_path), Path(out_dir)
    archive_hash = hashlib.sha256(zip_path.read_bytes()).hexdigest()
    if archive_hash != EXPECTED_ZIP_SHA256:
        raise ValueError("CUAD archive checksum changed. Review the new source before changing the pin.")
    with zipfile.ZipFile(zip_path) as z:
        full = json.loads(z.read("CUADv1.json"))["data"]
        test_titles = {x["title"] for x in json.loads(z.read("test.json"))["data"]}
    if len({x["title"] for x in full}) != len(full):
        raise ValueError("Duplicate source document titles")
    rank = lambda x: hashlib.sha256(f"{seed}:{x['title']}".encode()).hexdigest()
    dev = sorted((d for d in full if d["title"] not in test_titles), key=rank)
    test = sorted((d for d in full if d["title"] in test_titles), key=rank)
    if dev_count > len(dev) or test_count > len(test):
        raise ValueError("Requested subset exceeds available source split")
    inputs, gold, selected_titles, selected_hashes = [], [], {}, set()
    for split, docs in [("dev", dev[:dev_count]), ("test", test[:test_count])]:
        selected_titles[split] = [x["title"] for x in docs]
        for document in docs:
            document_id = "cuad_" + hashlib.sha256(document["title"].encode()).hexdigest()[:20]
            for p_index, paragraph in enumerate(document["paragraphs"]):
                context = paragraph["context"]
                text_hash = hashlib.sha256(context.encode()).hexdigest()
                if text_hash in selected_hashes:
                    raise ValueError("Duplicate context in subset; review selection")
                selected_hashes.add(text_hash)
                context_id = f"{document_id}:p{p_index}"
                inputs.append({"schema_version": "1.0", "document_id": document_id,
                               "context_id": context_id, "source_title": document["title"],
                               "split": split, "language": "en", "raw_text": context})
                for qa in paragraph["qas"]:
                    answers = []
                    for answer in qa["answers"]:
                        start, text = answer["answer_start"], answer["text"]
                        end = start + len(text)
                        if start < 0 or context[start:end] != text:
                            raise ValueError(f"Invalid source answer offset: {qa['id']}")
                        answers.append({"start": start, "end": end, "text": text})
                    impossible = qa.get("is_impossible", not answers)
                    if bool(impossible) != (not answers):
                        raise ValueError(f"Contradictory answerability: {qa['id']}")
                    gold.append({"schema_version": "1.0", "document_id": document_id,
                                 "context_id": context_id, "qa_id": qa["id"],
                                 "category": qa["id"].rsplit("__", 1)[-1],
                                 "question": qa["question"], "split": split,
                                 "task": "clause_extraction_qa", "is_impossible": impossible,
                                 "answers": answers, "risk_label": None})
    manifest = {
        "source_url": SOURCE_URL, "source_sha256": archive_hash, "seed": seed,
        "license": "CC BY 4.0", "attribution": "The Atticus Project; Hendrycks et al., CUAD (2021)",
        "license_url": "https://creativecommons.org/licenses/by/4.0/",
        "source_page": "https://www.atticusprojectai.org/cuad/",
        "changes": "Deterministic document subset; SQuAD annotations converted to JSONL with end offsets. Text unchanged.",
        "split_policy": "dev from official training complement; test from official test titles; whole documents",
        "documents": len(dev[:dev_count]) + len(test[:test_count]),
        "contexts": len(inputs), "qa_records": len(gold),
        "answer_spans": sum(len(x["answers"]) for x in gold),
        "unanswerable_qa_records": sum(x["is_impossible"] for x in gold),
        "categories": sorted({x["category"] for x in gold}), "selected_titles": selected_titles,
        "note": "CUAD labels identify clause categories/spans, not risky/safe or Turkish legal validity.",
    }
    save_jsonl(out_dir / "inputs.jsonl", inputs)
    save_jsonl(out_dir / "gold_qa.jsonl", gold)
    save_json(out_dir / "manifest.json", manifest)
    return manifest
