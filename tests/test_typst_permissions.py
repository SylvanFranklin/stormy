from __future__ import annotations

import subprocess
import tempfile
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
TYPST_OUTPUTS = ROOT / "typst" / "outputs"


class TypstPermissionTests(unittest.TestCase):
    def test_entrypoints_do_not_escape_the_project_root(self) -> None:
        """Catch paths broken by moving Typst sources between directories."""
        with tempfile.TemporaryDirectory() as tmp:
            for entrypoint in sorted(TYPST_OUTPUTS.glob("*.typ")):
                with self.subTest(entrypoint=entrypoint.name):
                    result = subprocess.run(
                        [
                            "typst",
                            "compile",
                            "--root",
                            str(ROOT),
                            "--diagnostic-format",
                            "short",
                            str(entrypoint),
                            str(Path(tmp) / f"{entrypoint.stem}.pdf"),
                        ],
                        cwd=ROOT,
                        check=False,
                        text=True,
                        stdout=subprocess.PIPE,
                        stderr=subprocess.PIPE,
                    )
                    self.assertNotIn(
                        "access denied",
                        result.stderr.lower(),
                        result.stderr,
                    )


if __name__ == "__main__":
    unittest.main()
