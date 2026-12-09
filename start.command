#!/bin/sh
# Starts Math Explainer. Keep this window open while you use it.
cd "$(dirname "$0")" || exit 1
python3 -B server.py 5191 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null' EXIT INT TERM HUP
sleep 1
open "http://localhost:5191" 2>/dev/null
echo "Press Ctrl+C to stop."
wait
