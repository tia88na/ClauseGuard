"""Extract, segment and normalize contracts while preserving evidence offsets.

Offsets are Python Unicode character indices into raw_text, end-exclusive.
They are NOT PDF coordinates or offsets into normalized_text.
"""
from __future__ import annotations

import hashlib
import re
import unicodedata
from pathlib import Path

SCHEMA_VERSION = "1.0"
HEADING = re.compile(
    r"(?im)^[ \t]*(?:(?:madde|article|section)[ \t]+\d+(?:\.\d+)*(?:[.):\-–]?[ \t]+|[.):\-–]?$)"
    r"|\d+(?:\.\d+)*[.)][ \t]+|\d+\.\d+[ \t]+)"
)


class ExtractionError(ValueError):
    """A document cannot safely be treated as complete extracted text."""


def normalize_text(text: str) -> str:
    # Keep case, Turkish characters, negation, amounts and punctuation.
    text = unicodedata.normalize("NFC", text).replace("\u00a0", " ")
    return re.sub(r"\s+", " ", text).strip()


def _digest(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def extract_document(path: str | Path) -> tuple[str, list[dict], list[str]]:
    path = Path(path)
    suffix = path.suffix.lower()
    blocks: list[tuple[str, int | None, str]] = []
    warnings: list[str] = []
    if suffix == ".txt":
        blocks.append((path.read_text(encoding="utf-8-sig"), None, "text"))
    elif suffix == ".pdf":
        from pypdf import PdfReader
        reader = PdfReader(str(path))
        if reader.is_encrypted:
            raise ExtractionError("Şifreli PDF desteklenmiyor; şifresiz bir kopya kullanın.")
        empty = []
        for page_number, page in enumerate(reader.pages, 1):
            content = page.extract_text() or ""
            if not content.strip():
                empty.append(page_number)
            blocks.append((content, page_number, "page"))
        if empty:
            raise ExtractionError(
                f"Metinsiz PDF sayfaları: {empty}. OCR veya sayfa kontrolü gerekli; "
                "kısmi belge analiz edilmedi."
            )
        warnings.append("PDF okuma sırası sezgiseldir; çok sütun ve karmaşık tabloları kontrol edin. "
                        "Metin içeren sayfalardaki resim içi yazılar da atlanabilir; OCR uygulanmadı.")
    elif suffix == ".docx":
        from docx import Document
        from docx.table import Table
        doc = Document(str(path))

        def walk(container):
            for item in container.iter_inner_content():
                if isinstance(item, Table):
                    # Merged cells can repeat the same XML object.
                    seen = set()
                    for row in item.rows:
                        for cell in row.cells:
                            if cell._tc not in seen:
                                seen.add(cell._tc)
                                yield from walk(cell)
                elif item.text.strip():
                    yield item.text, None, "paragraph"

        blocks.extend(walk(doc))
        warnings.append("DOCX ana gövde ve tablolar okundu; sayfa numarası yok. "
                        "Üst/alt bilgi, metin kutusu ve izlenen değişiklikler kapsam dışı.")
        if doc.element.xpath(".//w:numPr"):
            warnings.append("Word otomatik numaralandırması görüldü; madde numaraları metinde olmayabilir. "
                            "Bölüm sınırlarını elle kontrol edin.")
    else:
        raise ExtractionError(f"Desteklenmeyen uzantı: {suffix}. PDF, DOCX veya TXT kullanın.")
    raw_parts, locations, offset = [], [], 0
    for content, page, kind in blocks:
        if raw_parts:
            raw_parts.append("\n\n")
            offset += 2
        start = offset
        raw_parts.append(content)
        offset += len(content)
        locations.append({"start": start, "end": offset, "page": page, "kind": kind})
    raw = "".join(raw_parts)
    if not raw.strip():
        raise ExtractionError("Belgeden metin çıkarılamadı.")
    return raw, locations, warnings


def _trim(text: str, start: int, end: int) -> tuple[int, int]:
    while start < end and text[start].isspace():
        start += 1
    while end > start and text[end - 1].isspace():
        end -= 1
    return start, end


def _split_span(raw: str, start: int, end: int, limit: int):
    while start < end:
        stop = min(start + limit, end)
        if stop < end:
            candidates = list(re.finditer(r"\s+", raw[start + limit // 2:stop]))
            if candidates:
                stop = start + limit // 2 + candidates[-1].start()
        a, b = _trim(raw, start, stop)
        if a < b:
            yield a, b
        start = stop
        while start < end and raw[start].isspace():
            start += 1


def process_text(raw_text: str, *, source_name: str = "inline", language: str = "unknown",
                 max_chars: int = 2000, locations: list[dict] | None = None,
                 warnings: list[str] | None = None) -> dict:
    if max_chars < 100:
        raise ValueError("max_chars must be at least 100")
    if not raw_text.strip():
        raise ExtractionError("Boş metin işlenemez.")
    warnings = list(warnings or [])
    locations = locations or [{"start": 0, "end": len(raw_text), "page": None, "kind": "text"}]
    document_id = "doc_" + _digest(raw_text)[:20]
    headings = list(HEADING.finditer(raw_text))
    spans = []
    if headings:
        if raw_text[:headings[0].start()].strip():
            spans.append((0, headings[0].start(), "preamble", None))
        for i, match in enumerate(headings):
            stop = headings[i + 1].start() if i + 1 < len(headings) else len(raw_text)
            label = match.group().strip()
            spans.append((match.start(), stop, "clause", label))
        strategy = "line_heading"
    else:
        bounds = [0] + [m.end() for m in re.finditer(r"\n[ \t]*\n+", raw_text)] + [len(raw_text)]
        spans = [(a, b, "paragraph", None) for a, b in zip(bounds, bounds[1:])]
        strategy = "paragraph_fallback"
        warnings.append("Madde başlığı bulunamadı; paragraflar/parçalar kullanıldı. "
                        "Bunları doğrulanmış hukuki madde sınırı saymayın.")
    chunks, clause_index = [], 0
    for start, end, kind, label in spans:
        start, end = _trim(raw_text, start, end)
        if start == end:
            continue
        clause_index += 1
        clause_id = f"{document_id}:c{clause_index:04d}"
        parts = list(_split_span(raw_text, start, end, max_chars))
        for part_index, (a, b) in enumerate(parts, 1):
            pages = sorted({x["page"] for x in locations
                            if x["page"] is not None and x["start"] < b and x["end"] > a})
            chunks.append({
                "chunk_id": f"{clause_id}:p{part_index:03d}", "clause_id": clause_id,
                "clause_index": clause_index, "part_index": part_index,
                "part_count": len(parts), "kind": kind, "heading": label,
                "char_start": a, "char_end": b, "raw_text": raw_text[a:b],
                "text": normalize_text(raw_text[a:b]), "pages": pages,
            })
    if any(c["part_count"] > 1 for c in chunks):
        warnings.append("Uzun maddeler bölündü; aynı clause_id altındaki tüm parçaları birlikte analiz edin.")
    return {
        "schema_version": SCHEMA_VERSION, "document_id": document_id,
        "source_name": source_name, "language": language,
        "raw_text": raw_text, "normalized_text": normalize_text(raw_text),
        "raw_sha256": _digest(raw_text), "segmentation_strategy": strategy,
        "offset_unit": "python_unicode_characters_in_raw_text_end_exclusive",
        "warnings": warnings, "clauses": chunks,
    }


def process_document(path: str | Path, *, language: str = "unknown", max_chars: int = 2000) -> dict:
    raw, locations, warnings = extract_document(path)
    return process_text(raw, source_name=Path(path).name, language=language,
                        max_chars=max_chars, locations=locations, warnings=warnings)
