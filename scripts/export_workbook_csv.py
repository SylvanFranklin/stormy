#!/usr/bin/env python3
from __future__ import annotations

import argparse
import csv
import io
import base64
import re
import zipfile
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse
from http.cookiejar import CookieJar
from urllib.request import HTTPCookieProcessor, Request, build_opener
import xml.etree.ElementTree as ET

from build_gift_pairs import build_pairs, expanded_copies, gift_rows, write_pairs
from clean_csv_data import clean_csv_directory

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_OUTDIR = ROOT / "data"
OBSOLETE_THEME_SHEETS = {"LATEST-THEMES", "New-Themes", "Themes-V4"}
EXCEL_WORKBOOK = "Stormy Seas New Master Sheet.xlsx"
# Older saved workbooks may omit these worksheets; retain the existing CSVs.
OPTIONAL_XLSX_SHEETS = {"voyage", "damage-tokens"}
EXCEL_SHEETS = {
    "themes": "themes.csv",
    "hospitality": "hospitality.csv",
    "gifts": "gifts.csv",
    "gift definitions": "gift-definitions.csv",
    "gift pairs": "gift-pairs-source.csv",
    "combat-cards": "combat-cards.csv",
    "combat-dice": "combat-dice.csv",
    "helen year": "helen-year-deck.csv",
    "experts": "experts.csv",
    "heroes": "heros.csv",
    "voyage": "voyage.csv",
    "damage-tokens": "damage-tokens.csv",
}
OPTIONAL_XLSX_SHEETS.update({"gift definitions", "gift pairs"})

NS = {
    "main": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
    "rel": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    "pkgrel": "http://schemas.openxmlformats.org/package/2006/relationships",
}


def col_to_index(cell_ref: str) -> int:
    letters = "".join(ch for ch in cell_ref if ch.isalpha())
    idx = 0
    for ch in letters:
        idx = idx * 26 + (ord(ch.upper()) - ord("A") + 1)
    return max(idx - 1, 0)


def read_shared_strings(zf: zipfile.ZipFile) -> list[str]:
    try:
        root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
    except KeyError:
        return []

    strings = []
    for si in root.findall("main:si", NS):
        parts = [t.text or "" for t in si.findall(".//main:t", NS)]
        strings.append("".join(parts))
    return strings


def workbook_sheets(zf: zipfile.ZipFile) -> list[tuple[str, str]]:
    workbook = ET.fromstring(zf.read("xl/workbook.xml"))
    rels = ET.fromstring(zf.read("xl/_rels/workbook.xml.rels"))
    rel_map = {
        rel.attrib["Id"]: rel.attrib["Target"]
        for rel in rels.findall("pkgrel:Relationship", NS)
    }

    sheets = []
    for sheet in workbook.findall("main:sheets/main:sheet", NS):
        name = sheet.attrib["name"]
        rel_id = sheet.attrib[f"{{{NS['rel']}}}id"]
        target = rel_map[rel_id].lstrip("/")
        if not target.startswith("xl/"):
            target = f"xl/{target}"
        sheets.append((name, target))
    return sheets


def cell_text(cell: ET.Element, shared_strings: list[str], round_numbers: bool = False) -> str:
    cell_type = cell.attrib.get("t")
    if cell_type == "inlineStr":
        return "".join(t.text or "" for t in cell.findall(".//main:t", NS))

    value = cell.find("main:v", NS)
    if value is None or value.text is None:
        return ""

    text = value.text
    if cell_type == "s":
        return shared_strings[int(text)]
    if cell_type == "b":
        return "TRUE" if text == "1" else "FALSE"
    if round_numbers and cell_type in (None, "n"):
        try:
            return excel_cell_text(float(text))
        except ValueError:
            return text
    return text


def parse_sheet(
    zf: zipfile.ZipFile, sheet_path: str, shared_strings: list[str], round_numbers: bool = False
) -> list[list[str]]:
    root = ET.fromstring(zf.read(sheet_path))
    rows = []
    for row in root.findall("main:sheetData/main:row", NS):
        values: list[str] = []
        for cell in row.findall("main:c", NS):
            ref = cell.attrib.get("r", "A1")
            col_idx = col_to_index(ref)
            while len(values) < col_idx:
                values.append("")
            values.append(cell_text(cell, shared_strings, round_numbers))
        rows.append(values)
    return rows


def excel_cell_text(value: object) -> str:
    if value is None:
        return ""
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    if isinstance(value, (int, float)):
        return str(int(Decimal(str(value)).to_integral_value(rounding=ROUND_HALF_UP)))
    return str(value)


def read_excel_sheets(workbook_name: str) -> dict[str, list[list[str]]]:
    """Read the saved or unsaved values from the named open Excel workbook."""
    try:
        import xlwings as xw
    except ImportError as exc:
        raise SystemExit("Excel import requires xlwings. Install it with: python3 -m pip install xlwings") from exc

    try:
        app = xw.apps.active
        matches = [book for book in app.books if book.name == workbook_name]
        if len(matches) != 1:
            raise SystemExit(f"Open exactly one Excel workbook named {workbook_name!r} and try again.")
        book = matches[0]
        sheets = {sheet.name.casefold(): sheet for sheet in book.sheets}
        if 'helen year' not in sheets and 'year' in sheets:
            sheets['helen year'] = sheets['year']
        missing = [name for name in EXCEL_SHEETS if name not in sheets and name not in OPTIONAL_XLSX_SHEETS]
        if missing:
            raise SystemExit(f"Missing Excel worksheets: {', '.join(missing)}")
        result = {}
        for name, filename in EXCEL_SHEETS.items():
            if name not in sheets:
                continue
            sheet = sheets[name]
            last = sheet.used_range.last_cell
            used = sheet.range((1, 1), (last.row, last.column))
            values = used.options(ndim=2).value
            formulas = used.formula
            if last.row == 1 and last.column == 1:
                formulas = [[formulas]]
            elif last.row == 1:
                formulas = [formulas]
            elif last.column == 1:
                formulas = [[formula] for formula in formulas]
            errors = {"#NULL!", "#DIV/0!", "#VALUE!", "#REF!", "#NAME?", "#NUM!", "#N/A", "#SPILL!", "#CALC!"}
            result[filename] = [
                [excel_cell_text(formulas[row_index][col] if cell is None and formulas[row_index][col] in errors else cell)
                 for col, cell in enumerate(row)]
                for row_index, row in enumerate(values)
            ]
        return result
    except SystemExit:
        raise
    except Exception as exc:
        raise SystemExit(f"Could not read the open Excel workbook: {exc}") from exc


def read_xlsx_sheets(xlsx_bytes: bytes) -> dict[str, list[list[str]]]:
    """Read the master workbook's worksheets from a saved .xlsx file."""
    try:
        zf = zipfile.ZipFile(io.BytesIO(xlsx_bytes))
    except zipfile.BadZipFile as exc:
        raise SystemExit("The workbook is not a valid .xlsx file.") from exc
    with zf:
        shared_strings = read_shared_strings(zf)
        sheets = {name.casefold(): path for name, path in workbook_sheets(zf)}
        if "helen year" not in sheets and "year" in sheets:
            sheets["helen year"] = sheets["year"]
        missing = [name for name in EXCEL_SHEETS if name not in sheets and name not in OPTIONAL_XLSX_SHEETS]
        if missing:
            raise SystemExit(f"Missing Excel worksheets: {', '.join(missing)}")
        for name in sorted(OPTIONAL_XLSX_SHEETS & EXCEL_SHEETS.keys()):
            if name not in sheets:
                print(f"Skipped missing worksheet: {name} (kept the existing {EXCEL_SHEETS[name]})")
        return {
            filename: parse_sheet(zf, sheets[name], shared_strings, round_numbers=True)
            for name, filename in EXCEL_SHEETS.items()
            if name in sheets
        }


def shared_link_candidates(url: str) -> list[str]:
    """Direct-download URLs to try for a OneDrive or SharePoint sharing link."""
    parsed = urlparse(url)
    query = [(k, v) for k, v in parse_qsl(parsed.query) if k != "download"]
    with_download = urlunparse(parsed._replace(query=urlencode(query + [("download", "1")])))
    encoded = base64.urlsafe_b64encode(url.encode()).decode().rstrip("=")
    shares_api = f"https://api.onedrive.com/v1.0/shares/u!{encoded}/root/content"
    host = parsed.netloc.lower()
    if "1drv.ms" in host or "onedrive.live.com" in host:
        return [shares_api, with_download, url]
    return [with_download, url, shares_api]


def fetch_workbook(source: str) -> bytes:
    """Read a workbook from a local path or download it from a sharing link."""
    path = Path(source).expanduser()
    if not source.startswith(("http://", "https://")):
        if not path.is_file():
            raise SystemExit(f"Workbook not found: {source}")
        return path.read_bytes()
    failures = []
    for candidate in shared_link_candidates(source):
        # SharePoint sets a guest session cookie on the first redirect and expects it back.
        opener = build_opener(HTTPCookieProcessor(CookieJar()))
        try:
            with opener.open(Request(candidate, headers={"User-Agent": "Mozilla/5.0"}), timeout=60) as response:
                data = response.read()
        except Exception as exc:  # try the next download form
            failures.append(f"{urlparse(candidate).netloc}: {exc}")
            continue
        if data.startswith(b"PK"):
            return data
        failures.append(f"{urlparse(candidate).netloc}: response was not an .xlsx file")
    raise SystemExit(
        "Could not download the workbook. Make sure the link lets anyone with it view the file.\n"
        + "\n".join(failures)
    )


def write_excel_csvs(sheets: dict[str, list[list[str]]], outdir: Path) -> list[Path]:
    outdir.mkdir(parents=True, exist_ok=True)
    written = []
    for filename, rows in sheets.items():
        target = outdir / filename
        with target.open("w", newline="", encoding="utf-8") as f:
            csv.writer(f).writerows(rows)
        written.append(target)
    return written


def explicit_gift_pairs(rows: list[dict[str, str]], definitions: list[dict[str, str]]) -> list[dict[str, str]]:
    """Expand the editable physical-pair table into the existing print schema."""
    from collections import Counter
    from build_gift_pairs import slug
    gifts = {slug(r['name']): r for r in definitions if r.get('Gift/Commod') in {'G', 'U', 'C', 'O'}}
    if len(gifts) != sum(r.get('Gift/Commod') in {'G', 'U', 'C', 'O'} for r in definitions):
        raise ValueError('Gift definitions contain duplicate names')
    counts = Counter()
    variants = 0
    result = []
    for line, row in enumerate(rows, 2):
        front, back = row.get('Front', '').strip(), row.get('Back', '').strip()
        try:
            quantity = int(row.get('Quantity', ''))
        except ValueError:
            raise ValueError(f'Gift pairs row {line}: quantity must be a positive integer')
        if quantity < 1 or slug(front) not in gifts:
            raise ValueError(f'Gift pairs row {line}: invalid front or quantity: {front!r}')
        key = slug(back)
        if key in ('sea-people', 'sea-peoples'):
            kind = 'soldier'
        elif key == slug(front):
            kind = 'self'
        elif key in gifts:
            kind = 'gift'
        elif key == 'baboon':
            kind = 'art'
        else:
            raise ValueError(f'Gift pairs row {line}: unknown back {back!r}')
        for _ in range(quantity):
            counts[slug(front)] += 1
            back_copy = ''
            if kind == 'gift':
                counts[key] += 1
                back_copy = str(counts[key])
            result.append({'front-name': gifts[slug(front)]['name'], 'front-copy': str(counts[slug(front)]),
                           'requested-back': back, 'back-kind': kind, 'back-name': back,
                           'back-copy': back_copy, 'back-variant': str(variants if kind == 'soldier' else 0)})
            if kind == 'soldier':
                variants += 1
    for key, gift in gifts.items():
        expected = int(gift.get('count') or 0)
        if counts[key] != expected:
            raise ValueError(f"Gift {gift['name']}: pairs use {counts[key]} copies, expected {expected}")
    return result


GIFT_DEFINITION_FIELDS = {
    'Name': 'name', 'Category code': 'Gift/Commod', 'Quantity': 'count',
    'Gold': 'gold', 'Gold subtotal': 'gold sub', 'Red': 'red', 'Red subtotal': 'red sub',
    'Black': 'black', 'Black subtotal': 'black sub', 'Alliance category': 'alliance categ',
    'Fame 1': 'fame 1', 'Fame 2': 'fame 2', 'Fame 3': 'fame 3', 'Fame 4': 'fame 4',
    'Fame total': 'fame*quant', 'Ring code': 'sub-ring', 'Ability': 'ability-text',
    'Non-fungible': 'non-fungible', 'Type': 'TYPE', 'Unused': 'unused-22',
    'Cargo type': 'cargo-type', 'Weapon exhaust rate': 'Weapone Exhaust Rate',
    'Weapon damage bonus': 'Weapon Damage Bonus',
}


def validate_damage_pairs(rows: list[list[str]]) -> None:
    if not rows or rows[0][:3] != ['Front', 'Back', 'Quantity']:
        raise ValueError('damage-tokens must begin with Front, Back, Quantity')
    names = {'heavy', 'medium', 'light', 'swept'}
    for line, row in enumerate(rows[1:], 2):
        # Rows from an EOF marker onward (such as a total) are dropped by the CSV cleaner.
        if row and row[0].strip().upper() == 'EOF':
            break
        if not any(cell.strip() for cell in row):
            continue
        if len(row) < 3:
            raise ValueError(f'damage-tokens row {line}: expected front, back and quantity')
        front, back = row[0].strip().lower(), row[1].strip().lower()
        if front not in names or back not in names:
            raise ValueError(f'damage-tokens row {line}: unknown face')
        try:
            quantity = int(row[2].strip())
        except ValueError:
            raise ValueError(f'damage-tokens row {line}: quantity must be a positive integer')
        if quantity < 1:
            raise ValueError(f'damage-tokens row {line}: quantity must be a positive integer')
        if front == back == 'swept':
            raise ValueError(f'damage-tokens row {line}: swept cannot be on both sides')


def main() -> int:
    parser = argparse.ArgumentParser(description="Export game data from the Excel master workbook.")
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--excel", nargs="?", const=EXCEL_WORKBOOK, metavar="WORKBOOK", help="read an open Excel workbook (default: %(const)s)")
    source.add_argument("--xlsx", metavar="PATH_OR_URL", help="read a saved .xlsx file or OneDrive/SharePoint sharing link")
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTDIR, help="output directory")
    args = parser.parse_args()
    outdir = args.output
    sheets = read_xlsx_sheets(fetch_workbook(args.xlsx)) if args.xlsx else read_excel_sheets(args.excel)
    if 'damage-tokens.csv' in sheets:
        try:
            validate_damage_pairs(sheets['damage-tokens.csv'])
        except ValueError as exc:
            raise SystemExit(str(exc)) from exc
    # Validate the new worksheets before overwriting any existing CSVs.
    definition_rows = sheets.get('gift-definitions.csv')
    pair_rows = sheets.get('gift-pairs-source.csv')
    if (definition_rows is None) != (pair_rows is None):
        raise SystemExit('Both Gift definitions and Gift pairs worksheets are required together')
    if definition_rows is not None:
        if not definition_rows or set(definition_rows[0]) != set(GIFT_DEFINITION_FIELDS):
            raise SystemExit('Gift definitions has missing or unexpected column names')
        if not pair_rows or pair_rows[0][:3] != ['Front', 'Back', 'Quantity']:
            raise SystemExit('Gift pairs must begin with Front, Back, Quantity')
        definitions = [{GIFT_DEFINITION_FIELDS[k]: v for k, v in zip(definition_rows[0], row)}
                       for row in definition_rows[1:] if any(row)]
        pairs = [dict(zip(pair_rows[0], row)) for row in pair_rows[1:] if any(row)]
        try:
            explicit_gift_pairs(pairs, definitions)
        except (ValueError, KeyError) as exc:
            raise SystemExit(f'Invalid gift data: {exc}') from exc
    written = write_excel_csvs(sheets, outdir)
    gift_pairs_path = outdir / "gift-pairs.csv"
    for sheet_name in OBSOLETE_THEME_SHEETS:
        (outdir / f"{sheet_name}.csv").unlink(missing_ok=True)
    cleaned = clean_csv_directory(outdir)
    if 'gift-definitions.csv' in sheets and 'gift-pairs-source.csv' in sheets:
        with (outdir / 'gift-definitions.csv').open(newline='', encoding='utf-8') as f:
            reader = csv.DictReader(f)
            if set(reader.fieldnames or []) != set(GIFT_DEFINITION_FIELDS):
                raise SystemExit('Gift definitions has missing or unexpected column names')
            definitions = [{GIFT_DEFINITION_FIELDS[k]: v for k, v in row.items()} for row in reader]
        with (outdir / 'gift-pairs-source.csv').open(newline='', encoding='utf-8') as f:
            gift_pairs = explicit_gift_pairs(list(csv.DictReader(f)), definitions)
        # Older debug and preview consumers still use per-face back lists.
        from collections import defaultdict
        from build_gift_pairs import slug
        backs = defaultdict(list)
        for pair in gift_pairs:
            backs[slug(pair['front-name'])].append(pair['back-name'])
            if pair['back-kind'] == 'gift':
                backs[slug(pair['back-name'])].append(pair['front-name'])
        for definition in definitions:
            definition['backs'] = ', '.join(backs[slug(definition['name'])])
        with (outdir / 'gifts.csv').open('w', newline='', encoding='utf-8') as f:
            writer = csv.DictWriter(f, fieldnames=definitions[0].keys())
            writer.writeheader()
            writer.writerows(definitions)
        gift_pair_warnings = []
    elif 'gift-definitions.csv' in sheets or 'gift-pairs-source.csv' in sheets:
        raise SystemExit('Both Gift definitions and Gift pairs worksheets are required together')
    else:
        gift_copies = expanded_copies(gift_rows(outdir / "gifts.csv"))
        gift_pairs, gift_pair_warnings = build_pairs(gift_copies)
    write_pairs(gift_pairs_path, gift_pairs)
    print(f"Wrote and cleaned {len(written)} CSV file(s) to {outdir}")
    for path, before, after in cleaned:
        print(f"{path}: {before} -> {after} rows")
    print(f"Wrote {len(gift_pairs)} gift pair(s) to {gift_pairs_path}")
    if gift_pair_warnings:
        print("Gift pairing warnings:")
        for warning in gift_pair_warnings:
            print(f"- {warning}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
