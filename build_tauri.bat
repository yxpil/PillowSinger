@echo off
rem Build PillowSinger Studio desktop shell (Tauri 2 + Rust, production features).
rem custom-protocol = production build: frontend assets (incl. desktop_boot.html) are embedded in the exe.
rem Output: src-tauri\target\release\pillowsinger-studio.exe  (+ ps-audio-stats.exe)
setlocal
cd /d "%~dp0src-tauri"
echo [PillowSinger] cargo build --release --features tauri/custom-protocol ...
cargo build --release --features tauri/custom-protocol
if errorlevel 1 (
  echo.
  echo [PillowSinger] Build FAILED. Check that Rust (MSVC toolchain) and WebView2 are installed.
  pause
  exit /b 1
)
echo.
echo [PillowSinger] Done:
echo   %~dp0src-tauri\target\release\pillowsinger-studio.exe
echo   %~dp0src-tauri\target\release\ps-audio-stats.exe
endlocal
