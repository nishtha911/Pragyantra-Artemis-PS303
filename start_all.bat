@echo off
echo =======================================
echo     Starting LearnIQ Environment
echo =======================================
echo.

:: Fix Docker Path Variables for the current command session
set "PATH=%PATH%;C:\Program Files\Docker\Docker\resources\bin"

echo [1/3] Cleaning up old Docker containers if any...
docker-compose down

echo [2/3] Starting Database Containers (Redis, Mongo, Postgres)...
docker-compose up -d

echo Waiting 5 seconds for MongoDB to initialize...
timeout /t 5 /nobreak > NUL

echo.
echo [3/3] Launching Frontend and Backend in new windows...
start "LearnIQ Frontend" cmd /k "cd frontend && npm run dev"
start "LearnIQ Backend" cmd /k "set ^"PATH=%PATH%;C:\Program Files\Docker\Docker\resources\bin^" && cd backend && call .venv\Scripts\activate && uvicorn main:app --reload --port 8000"

echo.
echo All processes have been launched in separate, accessible terminal windows!
echo You can manage them directly from those new windows.
pause
