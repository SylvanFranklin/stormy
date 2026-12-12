#!/usr/bin/env bash
# Render a Typst entrypoint to PNG pages so agents can look at the result.
# Usage: scripts/render_typst.bash ENTRY.typ [--pages 1-3] [--ppi 100] [--input key=value]...
# Writes output/previews/<entry>/page-N.png and prints the paths.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
[[ $# -ge 1 ]] || { sed -n 2,4p "$0"; exit 1; }
ENTRY="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"; shift
PPI=100; ARGS=()
while [[ $# -gt 0 ]]; do
  case "$1" in
    --ppi) PPI="$2"; shift 2 ;;
    --pages) ARGS+=(--pages "$2"); shift 2 ;;
    --input) ARGS+=(--input "$2"); shift 2 ;;
    *) echo "Unknown option: $1" >&2; exit 1 ;;
  esac
done
OUT="$ROOT/output/previews/$(basename "$ENTRY" .typ)"
rm -rf "$OUT"; mkdir -p "$OUT"
typst compile --root "$ROOT" --ppi "$PPI" ${ARGS[@]+"${ARGS[@]}"} "$ENTRY" "$OUT/page-{0p}.png"
ls "$OUT"/*.png
