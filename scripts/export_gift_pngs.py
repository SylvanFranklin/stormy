#!/usr/bin/env python3
"""Export each gift token as a named PNG with the Typst compiler."""

from __future__ import annotations

import argparse
import csv
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_GIFTS = ROOT / "data" / "gifts.csv"
DEFAULT_OUT = ROOT / "output" / "gifts"
ENTRYPOINT = ROOT / "typst" / "outputs" / "gift-export.typ"
GIFT_KINDS = {"G", "U", "C", "O"}


def slug(value: str) -> str:
    normalized = value.strip().lower().replace("&", "and")
    normalized = re.sub(r"[^a-z0-9]+", "-", normalized).strip("-")
    return re.sub(r"-+", "-", normalized)


def parse_count(value: str) -> int:
    if not value:
        return 0
    return int(float(value))


def gift_rows(path: Path) -> list[dict[str, str]]:
    with path.open(newline="", encoding="utf-8") as f:
        return [
            row
            for row in csv.DictReader(f)
            if row.get("Gift/Commod", "") in GIFT_KINDS
        ]


def output_name(name: str, copy_index: int, count: int, side: str) -> str:
    suffix = ""
    if count > 1:
        suffix += f"-copy-{copy_index + 1}"
    if side != "front":
        suffix += f"-{side}"
    return f"{slug(name)}{suffix}.png"


def export_gift(
    gift_slug: str,
    copy_index: int,
    side: str,
    out_path: Path,
) -> None:
    subprocess.run(
        [
            "typst",
            "compile",
            "--root",
            str(ROOT),
            "--format",
            "png",
            "--input",
            f"gift-slug={gift_slug}",
            "--input",
            f"copy-index={copy_index}",
            "--input",
            f"side={side}",
            str(ENTRYPOINT),
            str(out_path),
        ],
        cwd=ROOT,
        check=True,
    )


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--gifts", type=Path, default=DEFAULT_GIFTS)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    parser.add_argument(
        "--side",
        choices=("front", "back", "both"),
        default="front",
        help="Which side to export. Defaults to front gift tokens.",
    )
    args = parser.parse_args()

    args.out.mkdir(parents=True, exist_ok=True)
    rows = gift_rows(args.gifts)
    sides = ("front", "back") if args.side == "both" else (args.side,)
    exported = 0

    for row in rows:
        name = row["name"]
        gift_slug = slug(name)
        count = parse_count(row.get("count", ""))
        for copy_index in range(count):
            for side in sides:
                out_path = args.out / output_name(name, copy_index, count, side)
                export_gift(gift_slug, copy_index, side, out_path)
                exported += 1

    print(f"Exported {exported} gift PNG(s) to {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
