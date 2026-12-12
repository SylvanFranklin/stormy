#!/usr/bin/env bash
set -euo pipefail

root_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root_dir"

mkdir -p art-low-res

build_crop() {
  local source="$1"
  local crop="$2"
  local target="$3"

  magick "art/$source.png" \
    -crop "$crop" +repage \
    -resize 512x512 \
    "art-low-res/$target.png"
}

build_crop "helen" "760x760+75+0" "helen-face"
build_crop "helen-with-hands-over-eyes" "578x578+0+0" "helen-with-hands-over-eyes-face"
build_crop "helen-with-hands-over-eyes-and-cloud" "800x800+115+0" "helen-with-hands-over-eyes-and-cloud-face"
build_crop "helen-with-hands-over-eyes-grey" "540x540+0+0" "helen-with-hands-over-eyes-grey-face"
build_crop "helen-with-hands-over-eyes-grey-and-cloud" "800x800+115+0" "helen-with-hands-over-eyes-grey-and-cloud-face"

build_crop "daughter-of-kadashman-enlil" "650x650+275+0" "daughter-of-kadashman-enlil-face"
build_crop "daughter-of-mitanni" "650x650+275+0" "daughter-of-mitanni-face"
build_crop "daughter-of-tushratta" "650x650+275+0" "daughter-of-tushratta-face"
build_crop "kelu-hepa" "650x650+275+0" "kelu-hepa-face"

echo "Built Helen face crops in art-low-res/"
