@echo off
REM ClauseGuard - single command start. Runs the FastAPI service and the
REM Next.js interface together. Usage: run.bat
setlocal

if not exist ".env" (
  echo ERROR: .env not found.
  echo Copy .env.example to .env and add your API key, then run this again.
  exit /b 1
)

if not exist ".venv" (
  echo Creating the Python virtual environment...
  python -m venv .venv || exit /b 1
)

echo Installing Python dependencies...
".venv\Scripts\python.exe" -m pip install -q -r requirements.txt || exit /b 1

if not exist "frontend\node_modules" (
  echo Installing frontend dependencies, this takes a few minutes...
  pushd frontend
  call npm install || (popd & exit /b 1)
  popd
)

echo.
echo Starting the FastAPI service on http://localhost:8000
start "ClauseGuard API" ".venv\Scripts\python.exe" -m uvicorn src.api:app --port 8000

echo Waiting for the service to come up...
timeout /t 5 /nobreak >nul

echo Starting the Next.js interface on http://localhost:3000
echo Open http://localhost:3000 in your browser. Press Ctrl+C to stop.
echo.
cd frontend
npm run dev
