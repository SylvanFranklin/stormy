from __future__ import annotations

import importlib.util
import tempfile
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts/export_card_pngs.py"


def load_exporter():
    spec = importlib.util.spec_from_file_location("export_card_pngs", SCRIPT)
    if spec is None or spec.loader is None:
        raise RuntimeError("could not load card exporter")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class CardExportTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.exporter = load_exporter()

    def test_front_name_counts_match_deck_models(self) -> None:
        self.assertGreater(len(self.exporter.front_names("theme")), 0)
        self.assertGreater(len(self.exporter.front_names("hospitality")), 0)
        self.assertEqual(len(self.exporter.front_names("voyage")), 64)
        self.assertEqual(len(self.exporter.front_names("helen-year")), 22)
        self.assertGreater(len(self.exporter.front_names("combat")), 0)  # set by the combat-cards worksheet

    def test_helen_year_titles_keep_stable_effect_names(self) -> None:
        names = self.exporter.front_names("helen-year")
        self.assertEqual(names[4:9], ["Willing"] * 5)
        self.assertEqual(names[9:14], ["Unwilling"] * 5)
        self.assertEqual(names[14:18], [f"Escape {number}" for number in range(1, 5)])

    def test_theme_export_has_named_fronts_and_only_one_back(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            expected_fronts = len(self.exporter.front_names("theme"))
            total = self.exporter.export_deck("theme", Path(tmp), 72)
            files = sorted((Path(tmp) / "theme").glob("*.png"))
            self.assertEqual(total, expected_fronts + 1)
            self.assertEqual(len(files), expected_fronts + 1)
            self.assertTrue((Path(tmp) / "theme/back.png").exists())
            self.assertRegex(files[0].name, r"^\d{3}-")

    def test_voyage_export_has_four_named_backs(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            self.exporter.export_deck("voyage", Path(tmp), 72)
            folder = Path(tmp) / "voyage"
            backs = sorted(folder.glob("back-*.png"))
            self.assertEqual([path.name for path in backs], [
                "back-autumn.png", "back-spring.png", "back-summer.png", "back-winter.png"
            ])
            self.assertEqual(len(list(folder.glob("*.png"))), 68)


if __name__ == "__main__":
    unittest.main()
