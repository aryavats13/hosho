@echo off
echo =========================================
echo   Contract Management System
echo   Hosho Digital - Screening Exercise
echo =========================================
echo.
echo Installing dependencies...
pip install -r requirements.txt --quiet
if %errorlevel% neq 0 (
    echo ERROR: Failed to install dependencies.
    echo Please ensure Python 3.11+ and pip are installed.
    pause
    exit /b 1
)
echo Dependencies ready.
echo.
echo Starting server at http://localhost:8000
echo Press Ctrl+C to stop the server.
echo.
python main.py
pause
