@echo off
chcp 65001 >nul
setlocal
title MOREVits TensorBoard

cd /d "%~dp0"

set "PY="
if defined SVC_PY set "PY=%SVC_PY%"
if not defined PY if exist "%~dp0.venv\Scripts\python.exe" set "PY=%~dp0.venv\Scripts\python.exe"
if not defined PY if exist "%~dp0venv\Scripts\python.exe"  set "PY=%~dp0venv\Scripts\python.exe"
if not defined PY if exist "%~dp0workenv\Scripts\python.exe" set "PY=%~dp0workenv\Scripts\python.exe"
if not defined PY ( where python >nul 2>nul && set "PY=python" )
if not defined PY goto no_python

set "PORT=6006"
if not "%~1"=="" set "PORT=%~1"
set "NO_PROXY=localhost,127.0.0.1"

echo TensorBoard ^| logdir: %~dp0logs\44k
echo open: http://127.0.0.1:%PORT%
start "" http://127.0.0.1:%PORT%
"%PY%" -X utf8 -m tensorboard.main --logdir "%~dp0logs\44k" --port %PORT%
pause
exit /b 0

:no_python
echo [error] no Python interpreter found. set SVC_PY=... first.
pause
exit /b 1
