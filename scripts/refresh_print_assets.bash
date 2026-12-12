#!/usr/bin/env bash
set -euo pipefail

root_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root_dir"

out_dir="${1:-output/print-checks}"
mkdir -p "$out_dir"

echo "Pulling Excel workbook data..."
uv run python scripts/export_workbook_csv.py --excel

echo
echo "Rebuilding low-res art..."
bash scripts/low-res.bash

echo
echo "Building Helen face crops..."
bash scripts/build_helen_face_crops.bash

echo
echo "Normalizing art filenames..."
uv run python scripts/normalize_art_filenames.py --apply
uv run python scripts/normalize_art_filenames.py

echo
echo "Checking gift art mappings..."
uv run python scripts/report_art_mappings.py

echo
echo "Compiling Typst print outputs to $out_dir..."
typst compile --root . typst/outputs/gift.typ "$out_dir/gift.pdf"
typst compile --root . --input gift-mode=debug typst/outputs/gift.typ "$out_dir/gift-debug.pdf"

echo
echo "Done. Outputs:"
find "$out_dir" -maxdepth 1 -type f -name '*.pdf' -print | sort
