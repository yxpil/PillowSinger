@echo off
rem PillowSinger Studio launcher: opens the native desktop window (Tauri shell).
rem The shell starts the local engine hidden on its own; nothing to set up manually.
setlocal
cd /d "%~dp0"
set "EXE=%~dp0src-tauri\target\release\pillowsinger-studio.exe"
if exist "%EXE%" (
  start "" "%EXE%"
  exit /b 0
)
echo [PillowSinger] Desktop shell not built yet - run build_tauri.bat once, then try again.
pause
endlocal
