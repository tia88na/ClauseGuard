@echo off
setlocal
cd /d "%~dp0"

echo === ClauseGuard Single-Command Launcher ===

if not exist ".venv" (
    echo [1/3] Creating Python virtual environment (.venv)...
    python -m venv .venv
    .venv\Scripts\pip install -r requirements.txt
)

if not exist "frontend\node_modules" (
    echo [2/3] Installing frontend dependencies...
    npm install --prefix frontend
)

echo [3/3] Starting FastAPI (http://localhost:8000) and Next.js (http://localhost:3000)...
start "ClauseGuard API" cmd /k ".venv\Scripts\uvicorn src.api:app --reload --port 8000"
start "ClauseGuard Frontend" cmd /k "npm run dev --prefix frontend"

echo.
echo ClauseGuard is starting:
echo   Frontend : http://localhost:3000
echo   API Docs : http://localhost:8000/docs
echo.
endlocal
