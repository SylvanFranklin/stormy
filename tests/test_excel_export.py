from __future__ import annotations

import csv
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import export_workbook_csv as export


class FakeRange:
    last_cell = types.SimpleNamespace(row=2, column=2)
    value = [['name', 'value'], ['card', None]]
    formula = [['name', 'value'], ['card', '#VALUE!']]

    def options(self, **kwargs):
        return self


class FakeSheet:
    def __init__(self, name):
        self.name = name
        self.used_range = FakeRange()

    def range(self, *args):
        return FakeRange()


class ExcelExportTests(unittest.TestCase):
    def test_explicit_gift_pairs_expand_and_validate_faces(self):
        definitions = [
            {'name': 'Cup', 'Gift/Commod': 'U', 'count': '2'},
            {'name': 'Cloth', 'Gift/Commod': 'C', 'count': '1'},
            {'name': 'Rats', 'Gift/Commod': 'O', 'count': '1'},
        ]
        rows = [{'Front': 'Cup', 'Back': 'Cloth', 'Quantity': '1'},
                {'Front': 'Cup', 'Back': 'Sea People', 'Quantity': '1'},
                {'Front': 'Rats', 'Back': 'Rats', 'Quantity': '1'}]
        pairs = export.explicit_gift_pairs(rows, definitions)
        self.assertEqual([p['back-kind'] for p in pairs], ['gift', 'soldier', 'self'])
        with self.assertRaisesRegex(ValueError, 'expected 2'):
            export.explicit_gift_pairs(rows[1:], definitions)
        with self.assertRaisesRegex(ValueError, 'unknown back'):
            export.explicit_gift_pairs([{'Front': 'Cup', 'Back': 'typo', 'Quantity': '1'}], definitions)

    def excel_module(self, names):
        book = types.SimpleNamespace(name=export.EXCEL_WORKBOOK, sheets=[FakeSheet(n) for n in names])
        return types.SimpleNamespace(apps=types.SimpleNamespace(active=types.SimpleNamespace(books=[book])))

    def test_sheet_mapping_and_excel_errors(self):
        with patch.dict(sys.modules, {'xlwings': self.excel_module(export.EXCEL_SHEETS)}):
            sheets = export.read_excel_sheets(export.EXCEL_WORKBOOK)
        self.assertEqual(set(sheets), set(export.EXCEL_SHEETS.values()))

        self.assertEqual(sheets['combat-cards.csv'][1], ['card', '#VALUE!'])
        self.assertEqual(export.excel_cell_text(2.0), '2')
        self.assertEqual(export.excel_cell_text(True), 'TRUE')
        with tempfile.TemporaryDirectory() as tmp:
            export.write_excel_csvs(sheets, Path(tmp))
            with (Path(tmp) / 'combat-cards.csv').open(newline='', encoding='utf-8') as f:
                self.assertEqual(list(csv.reader(f)), sheets['combat-cards.csv'])

    def test_year_worksheet_alias(self):
        names = ['Year' if name == 'helen year' else name for name in export.EXCEL_SHEETS]
        with patch.dict(sys.modules, {'xlwings': self.excel_module(names)}):
            sheets = export.read_excel_sheets(export.EXCEL_WORKBOOK)
        self.assertIn('helen-year-deck.csv', sheets)

    def test_rounds_numeric_cells_to_nearest_integer(self):
        for value, expected in [(1.0, '1'), (1.49, '1'), (1.5, '2'),
                                (-1.49, '-1'), (-1.5, '-2'), (0, '0')]:
            with self.subTest(value=value):
                self.assertEqual(export.excel_cell_text(value), expected)
        self.assertEqual(export.excel_cell_text('1.0'), '1.0')

    def test_missing_sheet_fails_before_writing(self):
        names = [name for name in export.EXCEL_SHEETS if name != 'gifts']
        with patch.dict(sys.modules, {'xlwings': self.excel_module(names)}):
            with self.assertRaisesRegex(SystemExit, 'Missing Excel worksheets: gifts'):
                export.read_excel_sheets(export.EXCEL_WORKBOOK)


def make_xlsx(sheet_names, rows_xml):
    """Build a minimal .xlsx whose worksheets all contain rows_xml."""
    import io
    import zipfile
    main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
    rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
    pkg = 'http://schemas.openxmlformats.org/package/2006/relationships'
    sheets = ''.join(f'<sheet name="{n}" sheetId="{i}" r:id="rId{i}"/>' for i, n in enumerate(sheet_names, 1))
    # Absolute targets, as openpyxl and some Excel versions write them.
    rels = ''.join(f'<Relationship Id="rId{i}" Target="/xl/worksheets/sheet{i}.xml"/>' for i in range(1, len(sheet_names) + 1))
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, 'w') as zf:
        zf.writestr('xl/workbook.xml', f'<workbook xmlns="{main}" xmlns:r="{rel}"><sheets>{sheets}</sheets></workbook>')
        zf.writestr('xl/_rels/workbook.xml.rels', f'<Relationships xmlns="{pkg}">{rels}</Relationships>')
        zf.writestr('xl/sharedStrings.xml', f'<sst xmlns="{main}"><si><t>name</t></si><si><t>card</t></si></sst>')
        for i in range(1, len(sheet_names) + 1):
            zf.writestr(f'xl/worksheets/sheet{i}.xml', f'<worksheet xmlns="{main}"><sheetData>{rows_xml}</sheetData></worksheet>')
    return buffer.getvalue()


class SavedWorkbookTests(unittest.TestCase):
    ROWS = ('<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="inlineStr"><is><t>count</t></is></c></row>'
            '<row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2" t="e"><v>#REF!</v></c><c r="C2"><v>2.5</v></c></row>')

    def test_reads_worksheets_and_rounds_numbers_like_excel_import(self):
        names = ['Year' if n == 'helen year' else n.title() for n in export.EXCEL_SHEETS]
        sheets = export.read_xlsx_sheets(make_xlsx(names + ['Notes'], self.ROWS))
        self.assertEqual(set(sheets), set(export.EXCEL_SHEETS.values()))
        self.assertEqual(sheets['themes.csv'], [['name', '', 'count'], ['card', '#REF!', '3']])

    def test_missing_worksheet_and_bad_file(self):
        names = [n for n in export.EXCEL_SHEETS if n != 'gifts']
        with self.assertRaisesRegex(SystemExit, 'Missing Excel worksheets: gifts'):
            export.read_xlsx_sheets(make_xlsx(names, self.ROWS))
        with self.assertRaisesRegex(SystemExit, 'not a valid .xlsx'):
            export.read_xlsx_sheets(b'<html>sign in</html>')

    def test_optional_worksheets_may_be_missing(self):
        names = [n for n in export.EXCEL_SHEETS if n != 'combat-cards']
        with patch.object(export, 'OPTIONAL_XLSX_SHEETS', {'combat-cards'}):
            sheets = export.read_xlsx_sheets(make_xlsx(names, self.ROWS))
        self.assertNotIn('combat-cards.csv', sheets)
        self.assertIn('themes.csv', sheets)

    def test_sharing_link_download_forms(self):
        sharepoint = export.shared_link_candidates('https://x.sharepoint.com/:x:/g/abc?e=1')
        self.assertEqual(sharepoint[0], 'https://x.sharepoint.com/:x:/g/abc?e=1&download=1')
        onedrive = export.shared_link_candidates('https://1drv.ms/x/s!abc')
        self.assertTrue(onedrive[0].startswith('https://api.onedrive.com/v1.0/shares/u!'))


if __name__ == '__main__':
    unittest.main()
