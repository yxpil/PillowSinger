@echo off
rem PillowSinger Studio launcher (ASCII only on purpose: no code-page switching inside a .bat)
rem Double-click: launches the native desktop window (Tauri shell), no browser needed.
rem   start_singer.bat                  -> desktop window (backend started hidden by the shell)
rem   start_singer.bat --port 7870      -> browser fallback on another port (only when shell is missing / args given)
rem   start_singer.bat --no-open        -> browser fallback, do not auto-open the browser
setlocal
cd /d "%~dp0"
set "EXE=%~dp0src-tauri\target\release\pillowsinger-studio.exe"
if "%~1"=="" if exist "%EXE%" (
  start "" "%EXE%"
  exit /b 0
)

rem ---- browser fallback (dev / shell not built) ----
set "PYTHONUTF8=1"
set "PYTHONIOENCODING=utf-8"
set "PY=E:\workenv311\Scripts\python.exe"
if not exist "%PY%" (
  echo [PillowSinger] Python not found: %PY%
  echo Edit start_singer.bat and set PY to the python.exe that has torch / fastapi / faster-whisper / edge-tts installed.
  pause
  exit /b 1
)

title PillowSinger
"%PY%" server\main.py --port 7865 --open %*
if errorlevel 1 (
  echo.
  echo [PillowSinger] Server exited. If the port is busy, try:  start_singer.bat --port 7870
  pause
)
endlocal
