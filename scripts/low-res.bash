#!/usr/bin/env bash
set -euo pipefail

src_dir="art"
dest_dir="${src_dir%/}-low-res"
temp_dir="${dest_dir}.tmp"

echo "Copying $src_dir → $temp_dir"
rm -rf "$temp_dir"
rsync -a --exclude '*.DS_Store' "$src_dir/" "$temp_dir/"

echo "Converting all images in $temp_dir to lower-res PNGs..."
find "$temp_dir" -type f \( -iname '*.tif' -o -iname '*.tiff' -o -iname '*.png' \) | while read -r img; do
  base="${img%.*}"
  out="${base}.png"
  temp="${out}.tmp.png"
  echo "Processing: $(basename "$img")"
  ffmpeg -nostdin -hide_banner -loglevel error -y -i "$img" -vf "scale=iw/4:ih/4" -frames:v 1 -update 1 -pix_fmt rgba "$temp"
  if [[ "$(basename "$img")" == ship-*.png ]]; then
    magick "$temp" \
      -alpha set \
      -fuzz 8% \
      -fill none \
      -draw "color 0,0 floodfill" \
      -trim +repage \
      "$temp"
  fi
  mv "$temp" "$out"
  if [[ "$img" != "$out" ]]; then
    rm -f "$img"
  fi
done

rm -rf "$dest_dir"
mv "$temp_dir" "$dest_dir"
echo "Done! Low-res folder: $dest_dir"
