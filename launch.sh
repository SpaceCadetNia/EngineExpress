#!/usr/bin/env bash
# Launch the EngineExpress bench and open it in the browser. Ctrl-C stops it.
#
#   ./launch.sh                                   the goalpost scene (scenes/snowy-hall.scene.json)
#   ./launch.sh scene scenes/pm1225-run.scene.json    Pere Marquette 1225 running ([space] [R] [F])
#   ./launch.sh seasons                           1225 rolling through a time-lapse year (scenes/seasons-run.scene.json)
#   ./launch.sh asset recipe.gwr-hall-like        one asset on a snowy stage
#   ./launch.sh asset vegetation.tree.snow-conifer 3     ...with a seed
#   ./launch.sh verify                            run checks, tests and conformance instead
#
# Works from any directory. Needs Node 22.18+ (ee.mjs says how to upgrade if not) and, to view,
# a browser with WebGPU (current Chrome or Edge; Safari 26+).

set -euo pipefail
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "Node is not installed. Get the current LTS from https://nodejs.org" >&2
  exit 1
fi

mode="${1:-scene}"
case "$mode" in
  verify)
    exec node ee.mjs verify
    ;;
  scene)
    query="scene=/${2:-scenes/snowy-hall.scene.json}"
    ;;
  seasons)
    query="scene=/scenes/seasons-run.scene.json"
    ;;
  asset)
    if [ -z "${2:-}" ]; then echo "usage: ./launch.sh asset <asset-id> [seed]" >&2; exit 1; fi
    query="asset=$2&seed=${3:-1}"
    ;;
  -h|--help|help)
    sed -n '2,12p' "$0" | sed 's/^# \{0,1\}//'
    exit 0
    ;;
  *)
    echo "unknown mode '$mode' (try: ./launch.sh help)" >&2
    exit 1
    ;;
esac

node ee.mjs link >/dev/null   # also checks the Node version, with upgrade advice if it is too old

# first free port from 8787
port=8787
while lsof -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1; do port=$((port + 1)); done
url="http://localhost:$port/?$query"

# Run the CLI directly (not through ee.mjs) so $! is the server process itself and stopping it is
# certain. Its own banner goes to /dev/null; only real errors reach the terminal.
node packages/tooling/cli/src/main.ts serve --port "$port" >/dev/null 2> >(grep --line-buffered -v -E 'ExperimentalWarning|trace-warnings' >&2) &
server=$!
trap 'kill $server 2>/dev/null; echo; echo "stopped."' EXIT
trap 'exit 0' INT TERM

# wait for the server, then open the page
for _ in $(seq 1 50); do
  if curl -s -o /dev/null "http://localhost:$port/"; then break; fi
  sleep 0.2
done
echo
echo "EngineExpress bench: $url"
echo "drag to orbit, scroll to zoom; Ctrl-C to stop"
if [ "$(uname)" = "Darwin" ]; then
  open -a "Google Chrome" "$url" 2>/dev/null || open "$url"
elif command -v xdg-open >/dev/null 2>&1; then
  xdg-open "$url" >/dev/null 2>&1 || true
fi

wait $server
