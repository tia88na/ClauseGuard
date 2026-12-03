"""FastAPI bridge exposing ClauseGuard's two-stage pipeline to a Next.js frontend.

Run locally:
    uvicorn src.api:app --reload --port 8000

Interactive OpenAPI docs:
    http://localhost:8000/docs
"""

from __future__ import annotations

import json
import os
import tempfile
from pathlib import Path
from typing import Any

from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from src.analysis import create_analyzer
from src.analysis.llm_client import MODEL_PRICING_PER_1M
from src.analysis.schemas import (
    RISK_CATEGORY_DESCRIPTIONS,
    AnalysisMethod,
    DocumentAnalysisResult,
    RiskCategory,
)
from src.analysis.two_stage import TwoStageAnalyzer
from src.data.processing import process_document, process_text

ROOT = Path(__file__).resolve().parents[1]
DEMO_MANIFEST_PATH = ROOT / "data" / "demo_manifest.json"
PROCESSED_DIR = ROOT / "data" / "processed"
EVAL_RESULTS_PATH = ROOT / "data" / "eval_results.json"
ALLOWED_UPLOAD_EXTENSIONS = {".pdf", ".docx", ".txt"}


class AnalyzeTextRequest(BaseModel):
    text: str = Field(min_length=10, description="Raw contract text to analyze.")
    perspective: str = Field(
        default="kiracı",
        description="Party perspective (e.g. kiracı, müşteri, bilgiyi alan).",
    )
    source_name: str = Field(default="pasted_contract.txt")
    language: str = Field(default="tr")
    method: AnalysisMethod = Field(default=AnalysisMethod.TWO_STAGE_EXTRACTOR_CRITIC)
    always_run_critic: bool = Field(default=False)


class DemoContractSummary(BaseModel):
    dataset_id: str
    document_id: str
    split: str
    type: str
    perspective: str


def get_analyzer(always_run_critic: bool = False) -> TwoStageAnalyzer:
    """FastAPI dependency — override in tests with a mock TwoStageAnalyzer."""
    return TwoStageAnalyzer(always_run_critic=always_run_critic)


def _allowed_origins() -> list[str]:
    env_origins = os.getenv("CORS_ORIGINS", "")
    if env_origins.strip():
        return [o.strip() for o in env_origins.split(",") if o.strip()]
    return [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ]


app = FastAPI(
    title="ClauseGuard API",
    version="1.0.0",
    description="Two-stage Extractor + Critic contract risk analyzer API for Next.js.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_origins(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "clauseguard-api"}


@app.get("/api/categories")
def list_categories() -> list[dict[str, str]]:
    """Return the 12 target risk categories and Turkish descriptions."""
    return [
        {"id": cat.value, "description_tr": RISK_CATEGORY_DESCRIPTIONS[cat]}
        for cat in RiskCategory
    ]


@app.get("/api/demo-contracts", response_model=list[DemoContractSummary])
def list_demo_contracts() -> list[DemoContractSummary]:
    """List bundled demo/dev contracts so the UI can offer one-click demos."""
    if not DEMO_MANIFEST_PATH.exists():
        return []
    manifest = json.loads(DEMO_MANIFEST_PATH.read_text(encoding="utf-8"))
    return [
        DemoContractSummary(
            dataset_id=item["dataset_id"],
            document_id=item["document_id"],
            split=item["split"],
            type=item["type"],
            perspective=item["perspective"],
        )
        for item in manifest.get("catalog", [])
    ]


@app.get("/api/demo-contracts/{dataset_id}")
def get_demo_contract(dataset_id: str) -> dict[str, Any]:
    """Return processed JSON for a bundled demo contract (without gold labels)."""
    target = PROCESSED_DIR / f"{dataset_id}.json"
    if not target.exists() or target.parent.resolve() != PROCESSED_DIR.resolve():
        raise HTTPException(status_code=404, detail=f"Demo contract '{dataset_id}' not found.")
    return json.loads(target.read_text(encoding="utf-8"))


def _run_with_method(
    analyzer: TwoStageAnalyzer,
    document: dict[str, Any],
    *,
    perspective: str,
    method: AnalysisMethod,
    always_run_critic: bool = False,
) -> DocumentAnalysisResult:
    if method == AnalysisMethod.TWO_STAGE_EXTRACTOR_CRITIC:
        analyzer.always_run_critic = always_run_critic
        return analyzer.analyze_document(
            document,
            perspective=perspective,
            include_raw_text=True,
        )
    runner = create_analyzer(method=method, client=analyzer.client)
    return runner.analyze_document(
        document,
        perspective=perspective,
        include_raw_text=True,
    )


@app.get("/api/pricing")
def get_pricing() -> dict[str, dict[str, float]]:
    """Return published paid-tier per-1M token USD pricing used for R7 cost estimation."""
    return {
        model: {"input_per_1m_usd": inp, "output_per_1m_usd": out}
        for model, (inp, out) in MODEL_PRICING_PER_1M.items()
    }


@app.get("/api/eval-results")
def get_eval_results() -> dict[str, Any]:
    """Return the latest measured evaluation report produced by src/eval/run_eval.py."""
    if not EVAL_RESULTS_PATH.exists():
        return {
            "available": False,
            "message": (
                "Henüz canlı değerlendirme koşulmadı. Çalıştırmak için: "
                "python -m src.eval.run_eval --methods single_prompt chunked_checklist two_stage_extractor_critic"
            ),
        }
    data = json.loads(EVAL_RESULTS_PATH.read_text(encoding="utf-8"))
    return {"available": True, **data}


@app.post("/api/analyze-text", response_model=DocumentAnalysisResult)
def analyze_text_endpoint(
    payload: AnalyzeTextRequest,
    analyzer: TwoStageAnalyzer = Depends(get_analyzer),
) -> DocumentAnalysisResult:
    """Segment pasted contract text and run the selected analysis method (A, B, or C)."""
    try:
        document = process_text(
            payload.text,
            source_name=payload.source_name,
            language=payload.language,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    try:
        return _run_with_method(
            analyzer,
            document,
            perspective=payload.perspective,
            method=payload.method,
            always_run_critic=payload.always_run_critic,
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Analysis failed: {exc}") from exc


@app.post("/api/analyze-file", response_model=DocumentAnalysisResult)
async def analyze_file_endpoint(
    file: UploadFile = File(...),
    perspective: str = Form("kiracı"),
    language: str = Form("tr"),
    method: AnalysisMethod = Form(AnalysisMethod.TWO_STAGE_EXTRACTOR_CRITIC),
    always_run_critic: bool = Form(False),
    analyzer: TwoStageAnalyzer = Depends(get_analyzer),
) -> DocumentAnalysisResult:
    """Upload a PDF, DOCX, or TXT contract and return structured clause risk results."""
    filename = file.filename or "uploaded_contract.txt"
    suffix = Path(filename).suffix.lower()
    if suffix not in ALLOWED_UPLOAD_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type '{suffix}'. Allowed: .pdf, .docx, .txt",
        )

    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    tmp_path: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
            tmp.write(content)
            tmp_path = Path(tmp.name)

        document = process_document(tmp_path, language=language)
        document["source_name"] = filename
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    finally:
        if tmp_path is not None and tmp_path.exists():
            tmp_path.unlink(missing_ok=True)

    try:
        return _run_with_method(
            analyzer,
            document,
            perspective=perspective,
            method=method,
            always_run_critic=always_run_critic,
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Analysis failed: {exc}") from exc


@app.post("/api/analyze-demo/{dataset_id}", response_model=DocumentAnalysisResult)
def analyze_demo_endpoint(
    dataset_id: str,
    perspective: str | None = None,
    method: AnalysisMethod = AnalysisMethod.TWO_STAGE_EXTRACTOR_CRITIC,
    always_run_critic: bool = False,
    analyzer: TwoStageAnalyzer = Depends(get_analyzer),
) -> DocumentAnalysisResult:
    """Run analysis (Method A, B, or C) on a bundled processed demo contract (e.g. kira_01)."""
    document = get_demo_contract(dataset_id)
    resolved_perspective = perspective
    if not resolved_perspective:
        for item in list_demo_contracts():
            if item.dataset_id == dataset_id:
                resolved_perspective = item.perspective
                break
    resolved_perspective = resolved_perspective or "kiracı"

    try:
        return _run_with_method(
            analyzer,
            document,
            perspective=resolved_perspective,
            method=method,
            always_run_critic=always_run_critic,
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Analysis failed: {exc}") from exc
