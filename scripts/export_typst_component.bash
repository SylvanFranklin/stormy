#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 1 || $# -gt 2 ]]; then
  echo "usage: scripts/export_typst_component.bash <typst-file> [output-file]" >&2
  exit 2
fi

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SOURCE="$1"
OUT="${2:-}"

if [[ -z "$OUT" ]]; then
  NAME="$(basename "$SOURCE" .typ)"
  OUT="$ROOT/output/components/$NAME.pdf"
fi

mkdir -p "$(dirname "$OUT")"
typst compile --root "$ROOT" "$SOURCE" "$OUT"
