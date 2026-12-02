"""Execute data tests and save actual results; does not evaluate an LLM."""
import datetime
import importlib.metadata
import json
import platform
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from src.data.cuad import save_json

suite = unittest.defaultTestLoader.discover(str(ROOT / "tests"))
result = unittest.TextTestRunner(verbosity=2).run(suite)
save_json(ROOT / "docs/verification.json", {
    "run_at_utc": datetime.datetime.now(datetime.timezone.utc).isoformat(),
    "python": platform.python_version(), "platform": platform.system(),
    "dependencies": {p: importlib.metadata.version(p) for p in ["python-docx", "pypdf", "reportlab"]},
    "command": "python scripts/verify_pack.py", "tests_run": result.testsRun,
    "failures": len(result.failures), "errors": len(result.errors),
    "skipped": len(result.skipped), "passed": result.wasSuccessful(),
    "cuad": json.loads((ROOT / "data/cuad/manifest.json").read_text(encoding="utf-8")),
    "demo": json.loads((ROOT / "data/demo_manifest.json").read_text(encoding="utf-8")),
    "model_evaluation_performed": False, "human_annotation_review_performed": False,
    "scope": "Local component and generated data integrity tests; not end-to-end LLM or UI validation."
})
sys.exit(0 if result.wasSuccessful() else 1)
