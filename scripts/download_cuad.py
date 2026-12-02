"""Download the public official archive and verify the exact reviewed bytes."""
import hashlib
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from src.data.cuad import SOURCE_URL, EXPECTED_ZIP_SHA256

target = ROOT / "data/raw/cuad_data.zip"
target.parent.mkdir(parents=True, exist_ok=True)
with urllib.request.urlopen(SOURCE_URL, timeout=60) as response:
    payload = response.read()
if hashlib.sha256(payload).hexdigest() != EXPECTED_ZIP_SHA256:
    raise SystemExit("Source checksum changed; do not use until reviewed.")
target.write_bytes(payload)
print(target)
