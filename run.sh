#!/usr/bin/env bash
# ClauseGuard - single command start. Runs the FastAPI service and the
# Next.js interface together. Usage: ./run.sh
set -e

if [ ! -f .env ]; then
  echo "ERROR: .env not found."
  echo "Copy .env.example to .env and add your API key, then run this again."
  exit 1
fi

if [ ! -d .venv ]; then
  echo "Creating the Python virtual environment..."
  python3 -m venv .venv
fi

echo "Installing Python dependencies..."
.venv/bin/python -m pip install -q -r requirements.txt

if [ ! -d frontend/node_modules ]; then
  echo "Installing frontend dependencies, this takes a few minutes..."
  (cd frontend && npm install)
fi

echo
echo "Starting the FastAPI service on http://localhost:8000"
.venv/bin/python -m uvicorn src.api:app --port 8000 &
API_PID=$!
trap 'kill $API_PID 2>/dev/null' EXIT

echo "Waiting for the service to come up..."
sleep 5

echo "Starting the Next.js interface on http://localhost:3000"
echo "Open http://localhost:3000 in your browser. Press Ctrl+C to stop."
echo
cd frontend && npm run dev
