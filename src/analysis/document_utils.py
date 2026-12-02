"""Deterministic document grouping and quote verification utilities.

Follows docs/handoff.md:
- Group multi-part chunks sharing the same clause_id in part_index order.
- Exclude kind == "preamble" from risk classification (keep as document context).
- Never trust LLM-generated character offsets; compute exact offsets from raw_text.
- Provide both Python Unicode offsets and JavaScript UTF-16 offsets for Next.js.
"""

from __future__ import annotations

import re
from typing import Any

from src.analysis.schemas import ClauseGroup, QuoteSpan


def python_index_to_utf16(text: str, index: int) -> int:
    """Convert a Python code-point offset to a JavaScript UTF-16 code-unit offset."""
    clamped = max(0, min(index, len(text)))
    return len(text[:clamped].encode("utf-16-le")) // 2


def group_clauses(document: dict[str, Any]) -> tuple[str, list[ClauseGroup]]:
    """Aggregate process_document() chunks by clause_id and extract preamble context.

    Returns:
        (preamble_text, clause_groups) where clause_groups excludes preamble chunks.
    """
    raw_doc_text: str = document.get("raw_text", "")
    raw_chunks: list[dict[str, Any]] = document.get("clauses", [])

    preamble_parts: list[str] = []
    grouped: dict[str, list[dict[str, Any]]] = {}

    for chunk in raw_chunks:
        if chunk.get("kind") == "preamble":
            text = chunk.get("text", "").strip()
            if text:
                preamble_parts.append(text)
            continue
        grouped.setdefault(chunk["clause_id"], []).append(chunk)

    clause_groups: list[ClauseGroup] = []
    for clause_id, parts in grouped.items():
        ordered = sorted(parts, key=lambda p: p.get("part_index", 1))
        first = ordered[0]
        char_start = min(p["char_start"] for p in ordered)
        char_end = max(p["char_end"] for p in ordered)

        if raw_doc_text and char_end <= len(raw_doc_text):
            merged_raw = raw_doc_text[char_start:char_end]
        else:
            merged_raw = "\n".join(p.get("raw_text", "") for p in ordered)

        merged_text = " ".join(p.get("text", "").strip() for p in ordered if p.get("text"))
        pages = sorted({page for p in ordered for page in p.get("pages", [])})

        clause_groups.append(
            ClauseGroup(
                clause_id=clause_id,
                clause_index=first["clause_index"],
                kind=first.get("kind", "clause"),
                heading=first.get("heading"),
                raw_text=merged_raw,
                text=merged_text,
                char_start=char_start,
                char_end=char_end,
                utf16_start=python_index_to_utf16(raw_doc_text, char_start)
                if raw_doc_text
                else 0,
                utf16_end=python_index_to_utf16(raw_doc_text, char_end)
                if raw_doc_text
                else python_index_to_utf16(merged_raw, len(merged_raw)),
                pages=pages,
                part_count=len(ordered),
            )
        )

    clause_groups.sort(key=lambda c: c.clause_index)
    return "\n\n".join(preamble_parts), clause_groups


def verify_and_locate_quote(
    quote: str,
    clause: ClauseGroup,
    document_raw_text: str,
) -> QuoteSpan | None:
    """Verify that evidence_quote exists in the clause and return its raw_text span.

    Strategy:
      1. Exact substring match inside clause.raw_text.
      2. Whitespace-tolerant regex match inside clause.raw_text (handles PDF line breaks).
      3. Return None if the quote cannot be grounded (caller can trigger self-correction retry).
    """
    cleaned_quote = quote.strip()
    if not cleaned_quote:
        return None

    # 1. Exact match in clause.raw_text
    local_idx = clause.raw_text.find(cleaned_quote)
    if local_idx != -1:
        abs_start = clause.char_start + local_idx
        abs_end = abs_start + len(cleaned_quote)
        return QuoteSpan(
            char_start=abs_start,
            char_end=abs_end,
            utf16_start=python_index_to_utf16(document_raw_text, abs_start),
            utf16_end=python_index_to_utf16(document_raw_text, abs_end),
            match_type="exact_raw",
        )

    # 2. Whitespace-tolerant match (collapses newlines/spaces between tokens)
    tokens = cleaned_quote.split()
    if tokens:
        pattern = r"\s+".join(re.escape(tok) for tok in tokens)
        match = re.search(pattern, clause.raw_text, flags=re.IGNORECASE)
        if match:
            abs_start = clause.char_start + match.start()
            abs_end = clause.char_start + match.end()
            return QuoteSpan(
                char_start=abs_start,
                char_end=abs_end,
                utf16_start=python_index_to_utf16(document_raw_text, abs_start),
                utf16_end=python_index_to_utf16(document_raw_text, abs_end),
                match_type="normalized_fallback",
            )

    return None
