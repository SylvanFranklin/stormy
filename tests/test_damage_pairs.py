import csv
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from export_workbook_csv import validate_damage_pairs


class DamagePairsTests(unittest.TestCase):
    def test_current_pairs_are_valid(self):
        with (ROOT / "data/damage-tokens.csv").open(newline="") as f:
            rows = list(csv.reader(f))
        validate_damage_pairs(rows)

    def test_invalid_pairs_are_rejected(self):
        header = ["Front", "Back", "Quantity"]
        for row in (["Swept", "Swept", "1"],
                    ["Heavy", "Medium", "0"], ["Heavy", "unknown", "1"]):
            with self.subTest(row=row), self.assertRaises(ValueError):
                validate_damage_pairs([header, row])

    def test_rows_after_eof_are_ignored(self):
        validate_damage_pairs([["Front", "Back", "Quantity"], ["Heavy ", "Heavy", "2"],
                               ["EOF"], ["TOTAL", "", "32"]])


if __name__ == "__main__":
    unittest.main()
