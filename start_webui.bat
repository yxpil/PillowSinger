@echo off
chcp 65001 >nul
setlocal
title MOREVits WebUI

rem ============================================================
rem  MOREVits WebUI launcher (Windows)
rem  Optional:  start_webui.bat 7861        <- custom port
rem  Custom interpreter:  set SVC_PY=D:\envs\morevits\python.exe
rem ============================================================

cd /d "%~dp0"

set "PY="
if defined SVC_PY set "PY=%SVC_PY%"
if not defined PY if exist "%~dp0.venv\Scripts\python.exe" set "PY=%~dp0.venv\Scripts\python.exe"
if not defined PY if exist "%~dp0venv\Scripts\python.exe"  set "PY=%~dp0venv\Scripts\python.exe"
if not defined PY if exist "%~dp0workenv\Scripts\python.exe" set "PY=%~dp0workenv\Scripts\python.exe"
if not defined PY (
    where python >nul 2>nul && set "PY=python"
)
if not defined PY goto no_python
if not exist "webUI.py" goto no_script

set "PORT=7860"
if not "%~1"=="" set "PORT=%~1"
set "SVC_PORT=%PORT%"
set "PYTHONUTF8=1"
set "PYTHONIOENCODING=utf-8"
set "NO_PROXY=localhost,127.0.0.1"
set "no_proxy=localhost,127.0.0.1"

echo ============================================================
echo   MOREVits - MoE / Hybrid-Attention SVC WebUI
echo ------------------------------------------------------------
echo   Python : %PY%
echo   URL    : http://127.0.0.1:%PORT%
echo ============================================================
echo.

"%PY%" -X utf8 webUI.py
set "CODE=%ERRORLEVEL%"

echo.
if not "%CODE%"=="0" (
    echo [exit %CODE%] see logs\webui_error.log for the traceback
    echo common causes: port already in use / missing dependency / broken checkpoint
) else (
    echo [closed] WebUI stopped
)
pause
exit /b %CODE%

:no_python
echo [error] no Python interpreter found.
echo   create a venv ^(.venv / venv^) or run:  set SVC_PY=D:\envs\python.exe
pause
exit /b 1

:no_script
echo [error] webUI.py not found - run this script from the repository root.
pause
exit /b 1
