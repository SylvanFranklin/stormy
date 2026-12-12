#!/usr/bin/env python3
"""Clean exported CSV files.

Rules:
- Remove completely empty rows.
- If the first column of a row is "EOF" (case-insensitive, surrounding
  whitespace ignored), drop that row and every row after it.

Usage:
  python3 scripts/clean_csv_data.py
  python3 scripts/clean_csv_data.py data
  python3 scripts/clean_csv_data.py data clean-data
"""

from __future__ import annotations

import csv
import sys
from pathlib import Path
from tempfile import NamedTemporaryFile

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DATA_DIR = ROOT / "data"


def is_empty_row(row: list[str]) -> bool:
    return all(cell.strip() == "" for cell in row)


def is_eof_row(row: list[str]) -> bool:
    return bool(row) and row[0].strip().upper() == "EOF"


def cleaned_rows(rows: list[list[str]]) -> list[list[str]]:
    cleaned: list[list[str]] = []
    width = len(rows[0]) if rows else 0
    for row in rows:
        if is_eof_row(row) or any(cell.strip().upper() == "EOF" for cell in row):
            break
        if is_empty_row(row):
            continue
        if width and len(row) > width and all(cell.strip() == "" for cell in row[width:]):
            row = row[:width]
        if width and len(row) < width:
            row = row + [""] * (width - len(row))
        cleaned.append(row)
    return cleaned


def normalize_gifts_header(rows: list[list[str]]) -> None:
    if not rows:
        return

    header = rows[0]
    if len(header) > 2 and header[0].strip() == "" and header[1].strip() == "" and header[2] == "name":
        header[0] = "sheet-section"
        header[1] = "backs"

    for index, value in enumerate(header):
        if value.strip() == "Unique/Other Unique/Common/Uncommon":
            header[index] = "Gift/Commod"
        if value.strip() == "":
            header[index] = f"unused-{index + 1}"


def normalize_combat_rows(rows: list[list[str]]) -> list[list[str]]:
    if not rows:
        return rows

    width = 8
    normalized = []
    for index, row in enumerate(rows):
        if index == 0:
            header = (row + [""] * width)[:width]
            header[2] = "TOKEN ART"
            header[3] = "INSTRUCTIONS"
            header[4] = "ART"
            header[5] = "BACK ART"
            header[6] = "TYPE"
            header[7] = "FLAVOR"
            normalized.append(header)
            continue

        fixed = row[:width]
        if len(row) > width:
            flavor = " ".join(cell.strip() for cell in row[7:] if cell.strip())
            fixed = row[:7] + [flavor]
        if len(fixed) < width:
            fixed = fixed + [""] * (width - len(fixed))
        normalized.append(fixed)

    return normalized


def promote_header_row(rows: list[list[str]], required_headers: set[str]) -> list[list[str]]:
    for index, row in enumerate(rows):
        normalized = {cell.strip().upper() for cell in row}
        if required_headers.issubset(normalized):
            return rows[index:]
    return rows


def clean_csv_file(source: Path, destination: Path | None = None) -> tuple[int, int]:
    destination = destination or source

    with source.open(newline="", encoding="utf-8") as f:
        rows = list(csv.reader(f))

    cleaned = cleaned_rows(rows)
    if source.name == "Themes-V4.csv":
        cleaned = promote_header_row(cleaned, {"NAME", "COUNT", "BODY-TEXT", "ART"})
    if source.name == "gifts.csv":
        normalize_gifts_header(cleaned)
    if source.name == "combat.csv":
        cleaned = normalize_combat_rows(cleaned)
    destination.parent.mkdir(parents=True, exist_ok=True)

    if destination == source:
        with NamedTemporaryFile("w", newline="", encoding="utf-8", delete=False, dir=source.parent) as tmp:
            writer = csv.writer(tmp)
            writer.writerows(cleaned)
            tmp_path = Path(tmp.name)
        tmp_path.replace(source)
    else:
        with destination.open("w", newline="", encoding="utf-8") as f:
            writer = csv.writer(f)
            writer.writerows(cleaned)

    return len(rows), len(cleaned)


def clean_csv_directory(source_dir: Path, destination_dir: Path | None = None) -> list[tuple[Path, int, int]]:
    results = []
    for source in sorted(source_dir.glob("*.csv")):
        destination = destination_dir / source.name if destination_dir else source
        before, after = clean_csv_file(source, destination)
        results.append((destination, before, after))
    return results


def main() -> int:
    source_dir = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_DATA_DIR
    destination_dir = Path(sys.argv[2]) if len(sys.argv) > 2 else None

    results = clean_csv_directory(source_dir, destination_dir)
    print(f"Cleaned {len(results)} CSV file(s)")
    for path, before, after in results:
        print(f"{path}: {before} -> {after} rows")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
