from __future__ import annotations

import csv
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
GIFT_ENTRYPOINT = ROOT / "typst" / "outputs" / "gift.typ"
GIFT_EXPORT_ENTRYPOINT = ROOT / "typst" / "outputs" / "gift-export.typ"
EXPORT_GIFTS_SCRIPT = ROOT / "scripts" / "export_gift_pngs.py"
GIFTS_CSV = ROOT / "data" / "gifts.csv"


def run_checked(command: list[str]) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        command,
        cwd=ROOT,
        check=True,
        text=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )


def assert_png(test: unittest.TestCase, path: Path) -> None:
    test.assertTrue(path.exists(), f"missing PNG: {path}")
    test.assertGreater(path.stat().st_size, 0, f"empty PNG: {path}")
    with path.open("rb") as f:
        test.assertEqual(f.read(8), b"\x89PNG\r\n\x1a\n")


def physical_gift_count() -> int:
    total = 0
    with GIFTS_CSV.open(newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            if row.get("Gift/Commod", "") in {"G", "U", "C", "O"}:
                total += int(float(row.get("count") or 0))
    return total


class GiftCompileTests(unittest.TestCase):
    def test_single_gift_front_exports_png(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "canaanite-god.png"
            run_checked(
                [
                    "typst",
                    "compile",
                    "--root",
                    str(ROOT),
                    "--format",
                    "png",
                    "--input",
                    "gift-slug=canaanite-god",
                    "--input",
                    "copy-index=0",
                    "--input",
                    "side=front",
                    str(GIFT_EXPORT_ENTRYPOINT),
                    str(out),
                ]
            )
            assert_png(self, out)

    def test_single_gift_rowers_back_exports_png(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "music-girls-back.png"
            run_checked(
                [
                    "typst",
                    "compile",
                    "--root",
                    str(ROOT),
                    "--format",
                    "png",
                    "--input",
                    "gift-slug=music-girls",
                    "--input",
                    "copy-index=0",
                    "--input",
                    "side=back",
                    str(GIFT_EXPORT_ENTRYPOINT),
                    str(out),
                ]
            )
            assert_png(self, out)

    def test_compile_mode_exports_one_png_per_physical_gift(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            out_pattern = Path(tmp) / "gift-{0p}.png"
            run_checked(
                [
                    "typst",
                    "compile",
                    "--root",
                    str(ROOT),
                    "--input",
                    "gift-mode=compile",
                    "--format",
                    "png",
                    str(GIFT_ENTRYPOINT),
                    str(out_pattern),
                ]
            )
            pngs = sorted(Path(tmp).glob("gift-*.png"))
            self.assertEqual(len(pngs), physical_gift_count())
            assert_png(self, pngs[0])

    def test_export_script_can_export_selected_fronts_and_backs(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            fixture = tmp_path / "selected-gifts.csv"
            out_dir = tmp_path / "gifts"
            fixture.write_text(
                "\n".join(
                    [
                        "name,Gift/Commod,count",
                        "CANAANITE GOD,U,1",
                        "MUSIC GIRLS,U,1",
                    ]
                )
                + "\n",
                encoding="utf-8",
            )

            run_checked(
                [
                    sys.executable,
                    str(EXPORT_GIFTS_SCRIPT),
                    "--gifts",
                    str(fixture),
                    "--out",
                    str(out_dir),
                    "--side",
                    "both",
                ]
            )

            expected = [
                out_dir / "canaanite-god.png",
                out_dir / "canaanite-god-back.png",
                out_dir / "music-girls.png",
                out_dir / "music-girls-back.png",
            ]
            self.assertEqual(sorted(out_dir.glob("*.png")), sorted(expected))
            for path in expected:
                assert_png(self, path)


if __name__ == "__main__":
    unittest.main()
