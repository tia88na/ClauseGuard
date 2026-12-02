"""End-to-end orchestration for ClauseGuard.

Owner: Team Leader / Integration.

Flow: document -> data layer (process_document) -> clause groups -> one analysis
method -> schema validation -> evidence check -> AnalysisResult.

The analysis methods themselves are owned by other team members and are
registered here, so the interface, the evaluation runner and this file stay
decoupled. This module makes no model call of its own and never reads
data/labels/ or data/demo_source.json.
"""
from __future__ import annotations

import sys
import time
from pathlib import Path
from typing import Callable, Protocol

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from data import process_document  # noqa: E402  (data layer, Data Engineer)
from src.schemas import AnalysisResult, ClauseRisk, MethodName, Usage  # noqa: E402


class ClauseGroup(dict):
    """One full clause, with its split parts joined back together.

    Keys: clause_id, heading, text, raw_text, char_start, char_end, pages.
    """


def group_clauses(document: dict) -> list[ClauseGroup]:
    """Join chunks that share a clause_id, in document order.

    The data layer splits long clauses into parts; a model must see the whole
    clause, and evaluation counts one clause once. The preamble is kept out:
    it is introductory text and is not scored as a clause.
    """
    groups: dict[str, ClauseGroup] = {}
    for part in document["clauses"]:
        if part["kind"] == "preamble":
            continue
        group = groups.get(part["clause_id"])
        if group is None:
            groups[part["clause_id"]] = ClauseGroup(
                clause_id=part["clause_id"],
                heading=part.get("heading") or "",
                text=part["text"],
                raw_text=part["raw_text"],
                char_start=part["char_start"],
                char_end=part["char_end"],
                pages=list(part.get("pages") or []),
            )
            continue
        group["text"] = f"{group['text']} {part['text']}".strip()
        group["raw_text"] = f"{group['raw_text']}{part['raw_text']}"
        group["char_end"] = part["char_end"]
        for page in part.get("pages") or []:
            if page not in group["pages"]:
                group["pages"].append(page)
    return list(groups.values())


class Analyzer(Protocol):
    """Signature every analysis method must implement.

    Returns the clause verdicts plus the measured usage of that run.
    """

    def __call__(
        self,
        clauses: list[ClauseGroup],
        *,
        document_context: str,
        perspective: str,
    ) -> tuple[list[ClauseRisk], Usage]: ...


ANALYZERS: dict[MethodName, Analyzer] = {}


def register_analyzer(name: MethodName) -> Callable[[Analyzer], Analyzer]:
    """Decorator used by the analysis modules to plug a method in.

    Example, in src/analysis/single_prompt.py:

        @register_analyzer("single_prompt")
        def run(clauses, *, document_context, perspective): ...
    """

    def wrap(func: Analyzer) -> Analyzer:
        ANALYZERS[name] = func
        return func

    return wrap


def _load_analyzers() -> None:
    """Import the analysis modules so their registrations run.

    Missing modules are tolerated while the team is still building them.
    """
    for module in (
        "src.analysis.single_prompt",
        "src.analysis.chunked_checklist",
        "src.analysis.extractor_critic",
    ):
        try:
            __import__(module)
        except ModuleNotFoundError:
            continue


def check_evidence(result: AnalysisResult, document: dict) -> AnalysisResult:
    """Flag any evidence quote that is not present in the source text.

    The model can invent a quote. A risky verdict whose evidence cannot be
    found in raw_text is kept but marked, so the interface does not present an
    unverifiable quote as a source passage.
    """
    raw = document["raw_text"]
    normalized = document["normalized_text"]
    unverified = 0
    for clause in result.clauses:
        if not clause.is_risky or not clause.evidence_quote:
            continue
        quote = clause.evidence_quote
        if quote not in raw and " ".join(quote.split()) not in normalized:
            unverified += 1
    if unverified:
        result.warnings.append(
            f"{unverified} evidence quote(s) were not found in the source text."
        )
    return result


def analyze_contract(
    path: str | Path,
    *,
    method: MethodName = "extractor_critic",
    perspective: str = "kiracı",
    language: str = "tr",
) -> AnalysisResult:
    """Run one contract through one analysis method and return a validated result."""
    document = process_document(path, language=language)
    clauses = group_clauses(document)

    _load_analyzers()
    analyzer = ANALYZERS.get(method)
    if analyzer is None:
        raise NotImplementedError(
            f"Analysis method '{method}' is not registered yet. "
            "It is implemented in src/analysis/ and registered with "
            "@register_analyzer; see the Analyzer protocol in this file."
        )

    started = time.perf_counter()
    verdicts, usage = analyzer(
        clauses,
        document_context=document["normalized_text"],
        perspective=perspective,
    )
    usage.latency_seconds = round(time.perf_counter() - started, 3)

    known = {clause["clause_id"] for clause in clauses}
    kept, unknown = [], 0
    for verdict in verdicts:
        if verdict.clause_id in known:
            kept.append(verdict)
        else:
            unknown += 1

    result = AnalysisResult(
        document_id=document["document_id"],
        source_name=document["source_name"],
        method=method,
        perspective=perspective,
        clauses=kept,
        usage=usage,
        warnings=list(document.get("warnings") or []),
    )
    missing = len(known) - len({c.clause_id for c in kept})
    if missing:
        result.warnings.append(
            f"{missing} of {len(known)} clauses received no verdict from the model."
        )
    if unknown:
        result.warnings.append(
            f"{unknown} verdict(s) carried an unknown clause_id and were dropped."
        )
    return check_evidence(result, document)


if __name__ == "__main__":
    import argparse
    import json

    parser = argparse.ArgumentParser(description="Analyze one contract.")
    parser.add_argument("path")
    parser.add_argument("--method", default="extractor_critic")
    parser.add_argument("--perspective", default="kiracı")
    parser.add_argument("--language", default="tr")
    args = parser.parse_args()

    analysis = analyze_contract(
        args.path,
        method=args.method,
        perspective=args.perspective,
        language=args.language,
    )
    print(json.dumps(analysis.model_dump(), ensure_ascii=False, indent=2))
