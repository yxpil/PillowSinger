#!/usr/bin/env bash
# MOREVits WebUI launcher (Linux / macOS)
# usage: ./start_webui.sh [port]
set -e
cd "$(dirname "$0")"

PY="${SVC_PY:-}"
if [ -z "$PY" ]; then
  for c in .venv/bin/python venv/bin/python workenv/bin/python python3 python; do
    if command -v "$c" >/dev/null 2>&1 || [ -x "$c" ]; then PY="$c"; break; fi
  done
fi
[ -z "$PY" ] && { echo "[error] no python found; export SVC_PY=/path/to/python"; exit 1; }

export SVC_PORT="${1:-7860}"
export PYTHONUTF8=1
export NO_PROXY="localhost,127.0.0.1"

echo "============================================================"
echo "  MOREVits -- MoE / Hybrid-Attention SVC WebUI"
echo "  Python : $($PY -c 'import sys; print(sys.executable)')"
echo "  URL    : http://127.0.0.1:${SVC_PORT}"
echo "============================================================"
exec "$PY" -X utf8 webUI.py
