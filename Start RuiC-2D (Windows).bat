@echo off
rem One-click launcher for Windows: checks Node.js, Python and FFmpeg,
rem installs the Python image libraries into .venv the first time, starts the
rem server and opens the editor in your browser.
setlocal
cd /d "%~dp0"
title RuiC-2D
if "%YOUXING_PORT%"=="" set YOUXING_PORT=8796

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found. Install Node.js 20 or newer from https://nodejs.org and run this again.
  pause
  exit /b 1
)

if not exist ".venv\Scripts\python.exe" goto setup
".venv\Scripts\python.exe" -c "import PIL, numpy, cv2" >nul 2>nul
if errorlevel 1 goto setup
goto checks

:setup
echo First start: creating .venv and installing image libraries (your system Python is not changed)...
node scripts\setup.mjs
if errorlevel 1 (
  echo Setup did not finish. Make sure Python 3.10+ is installed with "Add Python to PATH" ticked, then try again.
  pause
  exit /b 1
)

:checks
where ffmpeg >nul 2>nul
if errorlevel 1 (
  echo Note: FFmpeg was not found. Importing voice clips and MP4/GIF export need it.
  echo Install it with:  winget install Gyan.FFmpeg   then restart this launcher.
  echo.
)

rem If the editor is already running, just open it.
powershell -NoProfile -Command "try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 http://127.0.0.1:%YOUXING_PORT%/api/projects | Out-Null; exit 0 } catch { exit 1 }" >nul 2>nul
if not errorlevel 1 (
  start "" http://127.0.0.1:%YOUXING_PORT%
  exit /b 0
)

start "" /b cmd /c "timeout /t 2 /nobreak >nul & start "" http://127.0.0.1:%YOUXING_PORT%"
echo Starting RuiC-2D on http://127.0.0.1:%YOUXING_PORT%  (close this window to stop)
node server.mjs
pause
