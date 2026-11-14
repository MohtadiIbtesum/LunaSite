@echo off
setlocal
cd /d "%~dp0"
set "LUNASITE_DATA_DIR="
set "LUNASITE_PROCESSED_DIR="
echo.
echo Once the server starts, open http://127.0.0.1:8765 in your browser.
echo Keep this window open while using LunaSite. Press Ctrl+C to stop.
echo.
"runtime\python.exe" -m uvicorn backend.app.server:app --host 127.0.0.1 --port 8765
if errorlevel 1 pause
