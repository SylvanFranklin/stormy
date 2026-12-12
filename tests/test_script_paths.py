from __future__ import annotations

import importlib.util
import sys
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = ROOT / "scripts"


def load_script(name: str):
    sys.path.insert(0, str(SCRIPTS))
    try:
        spec = importlib.util.spec_from_file_location(name, SCRIPTS / f"{name}.py")
        if spec is None or spec.loader is None:
            raise RuntimeError(f"could not load script module: {name}")
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        return module
    finally:
        sys.path.pop(0)


class ScriptPathTests(unittest.TestCase):
    def test_sheet_export_defaults_to_repo_data_dir(self) -> None:
        export_workbook_csv = load_script("export_workbook_csv")

        self.assertEqual(export_workbook_csv.DEFAULT_OUTDIR, ROOT / "data")

    def test_csv_helpers_default_to_repo_data_dir(self) -> None:
        clean_csv_data = load_script("clean_csv_data")
        build_gift_pairs = load_script("build_gift_pairs")

        self.assertEqual(clean_csv_data.DEFAULT_DATA_DIR, ROOT / "data")
        self.assertEqual(build_gift_pairs.DEFAULT_GIFTS, ROOT / "data" / "gifts.csv")
        self.assertEqual(build_gift_pairs.DEFAULT_OUT, ROOT / "data" / "gift-pairs.csv")

    def test_card_prints_default_to_output_dir(self) -> None:
        compile_card_prints = load_script("compile_card_prints")

        self.assertEqual(compile_card_prints.DEFAULT_OUT, ROOT / "output" / "card-print")
        self.assertEqual(
            set(compile_card_prints.DECK_CONFIG),
            {"theme", "hospitality", "voyage", "helen-year", "combat"},
        )


if __name__ == "__main__":
    unittest.main()
