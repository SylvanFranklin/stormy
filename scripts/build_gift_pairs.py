#!/usr/bin/env python3
"""Build physical gift front/back pairs from the Gifts sheet export."""

from __future__ import annotations

import csv
import re
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "data"
DEFAULT_GIFTS = DATA_DIR / "gifts.csv"
DEFAULT_OUT = DATA_DIR / "gift-pairs.csv"
GIFT_KINDS = {"G", "U", "C", "O"}


def slug(value: str) -> str:
    normalized = value.strip().lower().replace("&", "and")
    normalized = re.sub(r"[^a-z0-9]+", "-", normalized).strip("-")
    return re.sub(r"-+", "-", normalized)


def parse_count(value: str) -> int:
    if not value:
        return 0
    return int(float(value))


def parse_backs(value: str) -> list[str]:
    return [part.strip() for part in value.split(",") if part.strip()]


def back_for_copy(backs: list[str], copy_index: int) -> str:
    if not backs:
        return ""
    if len(backs) == 1:
        return backs[0]
    if copy_index < len(backs):
        return backs[copy_index]
    return backs[-1]


def gift_rows(path: Path) -> list[dict[str, str]]:
    with path.open(newline="", encoding="utf-8") as f:
        return [
            row
            for row in csv.DictReader(f)
            if row.get("Gift/Commod", "") in GIFT_KINDS
        ]


def expanded_copies(rows: list[dict[str, str]]) -> list[dict[str, object]]:
    copies: list[dict[str, object]] = []
    for row_index, row in enumerate(rows):
        backs = parse_backs(row.get("backs", ""))
        for copy_index in range(parse_count(row.get("count", ""))):
            name = row["name"]
            copies.append(
                {
                    "id": len(copies),
                    "row_index": row_index,
                    "name": name,
                    "slug": slug(name),
                    "copy_index": copy_index,
                    "desired_back": back_for_copy(backs, copy_index),
                }
            )
    return copies


def build_pairs(copies: list[dict[str, object]]) -> tuple[list[dict[str, str]], list[str]]:
    copies_by_slug: dict[str, list[dict[str, object]]] = defaultdict(list)
    for copy in copies:
        copies_by_slug[str(copy["slug"])].append(copy)

    used: set[int] = set()
    pairs: list[dict[str, str]] = []
    warnings: list[str] = []
    special_counts: dict[str, int] = defaultdict(int)

    def consume_copy(name: str, reciprocal_to: str = "") -> dict[str, object] | None:
        candidates = copies_by_slug.get(slug(name), [])
        reciprocal_slug = slug(reciprocal_to)
        preferred = [
            copy
            for copy in candidates
            if slug(str(copy["desired_back"])) == reciprocal_slug
        ]
        for copy in preferred + candidates:
            copy_id = int(copy["id"])
            if copy_id not in used:
                used.add(copy_id)
                return copy
        return None

    for front in copies:
        front_id = int(front["id"])
        if front_id in used:
            continue

        used.add(front_id)
        desired_back = str(front["desired_back"])
        desired_slug = slug(desired_back)
        back_kind = "blank"
        back_name = ""
        back_copy = ""
        back_variant = "0"

        if desired_back == "":
            warnings.append(f"{front['name']} copy {front['copy_index'] + 1}: no requested back")
        elif desired_slug == str(front["slug"]):
            back_kind = "self"
            back_name = desired_back
        elif desired_slug in {"rowers", "sea-people", "sea-peoples"}:
            back_kind = "soldier"
            back_name = desired_back
            back_variant = str(special_counts[desired_slug])
            special_counts[desired_slug] += 1
        elif desired_slug == "baboon":
            # The workbook deliberately uses the unscored Baboon artwork on
            # Cat's reverse; it is not a separate gift face to consume.
            back_kind = "art"
            back_name = desired_back
        elif desired_slug in copies_by_slug:
            back = consume_copy(desired_back, reciprocal_to=str(front["name"]))
            if back is None:
                back_kind = "missing"
                back_name = desired_back
                warnings.append(
                    f"{front['name']} copy {front['copy_index'] + 1}: "
                    f"requested back {desired_back}, but all copies were already used"
                )
            else:
                back_kind = "gift"
                back_name = str(back["name"])
                back_copy = str(int(back["copy_index"]) + 1)
        else:
            back_kind = "art"
            back_name = desired_back
            warnings.append(
                f"{front['name']} copy {front['copy_index'] + 1}: "
                f"requested non-gift back {desired_back}"
            )

        pairs.append(
            {
                "front-name": str(front["name"]),
                "front-copy": str(int(front["copy_index"]) + 1),
                "requested-back": desired_back,
                "back-kind": back_kind,
                "back-name": back_name,
                "back-copy": back_copy,
                "back-variant": back_variant,
            }
        )

    unused = [copy for copy in copies if int(copy["id"]) not in used]
    for copy in unused:
        warnings.append(f"{copy['name']} copy {int(copy['copy_index']) + 1}: not printed")

    return pairs, warnings


def write_pairs(path: Path, pairs: list[dict[str, str]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fields = (
        "front-name",
        "front-copy",
        "requested-back",
        "back-kind",
        "back-name",
        "back-copy",
        "back-variant",
    )
    with path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fields)
        writer.writeheader()
        writer.writerows(pairs)


def main() -> int:
    gifts_path = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_GIFTS
    out_path = Path(sys.argv[2]) if len(sys.argv) > 2 else DEFAULT_OUT
    copies = expanded_copies(gift_rows(gifts_path))
    pairs, warnings = build_pairs(copies)
    write_pairs(out_path, pairs)

    print(f"Wrote {len(pairs)} gift pair(s) to {out_path}")
    print(f"Consumed {len(copies)} physical gift copy/copies")
    if warnings:
        print("Pairing warnings:")
        for warning in warnings:
            print(f"- {warning}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
