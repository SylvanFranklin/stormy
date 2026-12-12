#!/usr/bin/env python3
"""Make ship art for a new player color by shifting the hue of the blue ship.

  python3 scripts/recolor_ship.py NAME HUE_DEGREES [SATURATION_SCALE] [DARKEN]

DARKEN (0 to 1) lowers the brightness of the hull; paler areas such as the sail
darken less, so they stay light.

Writes typst/assets/art/ship-NAME.png and prints the light and dark hull colors
for typst/lib/colors.typ. Only the blue hull and sail change; the mast, oar and
outlines keep their colors. Replace the result with drawn art when it exists.
"""
import colorsys
import sys
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / 'typst/assets/art'
BLUE_LIGHT, BLUE_DARK = '#B6D2EC', '#6C9AC9'


def shift(r, g, b, hue, scale, darken=0.0):
    h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
    if not (0.5 <= h <= 0.72 and s > 0.03):
        return r, g, b
    v *= 1 - darken * min(1, s / 0.46)
    return tuple(round(c * 255) for c in colorsys.hsv_to_rgb(hue, min(1, s * scale), v))


def main():
    name, hue = sys.argv[1], float(sys.argv[2]) / 360
    scale = float(sys.argv[3]) if len(sys.argv) > 3 else 1
    darken = float(sys.argv[4]) if len(sys.argv) > 4 else 0
    image = Image.open(ART / 'ship-blue.png').convert('RGBA')
    pixels = image.load()
    for x in range(image.width):
        for y in range(image.height):
            r, g, b, a = pixels[x, y]
            pixels[x, y] = (*shift(r, g, b, hue, scale, darken), a)
    image.save(ART / f'ship-{name}.png')
    for label, value in (('light', BLUE_LIGHT), ('dark', BLUE_DARK)):
        rgb = shift(*(int(value[i:i + 2], 16) for i in (1, 3, 5)), hue, scale, darken)
        print(f'{name} {label}: #' + ''.join(f'{c:02X}' for c in rgb))


if __name__ == '__main__':
    main()
