#!/bin/bash
set -e

echo "===================================================="
echo "   Starting Blazing Fast Background File Organizer"
echo "===================================================="

DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" >/dev/null 2>&1 && pwd )"
cd "$DIR"

echo "[1/3] Compiling C Daemon..."
cd daemon
make || gcc -O3 -Wall -o organizer-daemon main.c cJSON.c

cd ../ui
echo "[2/3] Installing UI Dependencies..."
if [ ! -d "node_modules" ]; then
    npm install
fi

echo "[3/3] Starting Next.js Control Panel..."
if command -v open >/dev/null 2>&1; then
    open http://localhost:3000 &
elif command -v xdg-open >/dev/null 2>&1; then
    xdg-open http://localhost:3000 &
fi

npm run dev
