#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

echo "=== ClauseGuard Single-Command Launcher ==="

# 1. Python virtual environment & dependencies
if [ ! -d ".venv" ]; then
  echo "[1/3] Creating Python virtual environment (.venv)..."
  python3 -m venv .venv
  .venv/bin/pip install -r requirements.txt
fi

# 2. Frontend dependencies
if [ ! -d "frontend/node_modules" ]; then
  echo "[2/3] Installing frontend dependencies..."
  npm install --prefix frontend
fi

# 3. Start FastAPI backend & Next.js frontend together
echo "[3/3] Starting FastAPI (http://localhost:8000) and Next.js (http://localhost:3000)..."

cleanup() {
  echo ""
  echo "Stopping ClauseGuard servers..."
  kill "${BACKEND_PID:-}" "${FRONTEND_PID:-}" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

.venv/bin/uvicorn src.api:app --reload --port 8000 &
BACKEND_PID=$!

npm run dev --prefix frontend &
FRONTEND_PID=$!

echo ""
echo "ClauseGuard is running:"
echo "  Frontend : http://localhost:3000"
echo "  API Docs : http://localhost:8000/docs"
echo "Press Ctrl+C to stop both servers."
echo ""

wait
