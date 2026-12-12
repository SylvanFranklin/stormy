#!/usr/bin/env python3
"""Derive the broken combat-dice artwork and the fist crop from the originals.

The broken pieces are cut out of the intact artwork so they keep its exact
line weight and colouring: each cut is a jagged line inked in the artwork's
outline colour, and the pieces are then rotated and pulled apart.

Usage: python3 scripts/make_broken_dice_art.py
Reads and writes art/*.png in the repository root.
"""
import math
import random
from pathlib import Path

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

ART = Path(__file__).resolve().parent.parent / "art"


def load(name, seed):
    """Load artwork, dropping stray marks that are not connected to `seed`."""
    image = Image.open(ART / f"{name}.png").convert("RGBA")
    alpha = image.getchannel("A")
    near = alpha.point(lambda a: 255 if a > 40 else 0).filter(ImageFilter.MaxFilter(9))
    ImageDraw.floodfill(near, seed, 128)
    keep = near.point(lambda a: 255 if a == 128 else 0)
    image.putalpha(ImageChops.multiply(alpha, keep))
    return image


def jagged(start, end, step, amplitude, rng, along=None):
    """Points from start to end, zigzagging by up to `amplitude`.

    The zigzag is perpendicular to the line unless `along` gives a direction;
    splintered wood uses offsets along the shaft for long, thin fibres.
    """
    (x0, y0), (x1, y1) = start, end
    length = math.hypot(x1 - x0, y1 - y0)
    ux, uy = (x1 - x0) / length, (y1 - y0) / length
    ox, oy = along or (-uy, ux)
    count = max(2, round(length / step))
    points = [start]
    for i in range(1, count):
        t = i / count
        sign = 1 if i % 2 else -1
        offset = sign * amplitude * rng.uniform(0.35, 1.0)
        points.append((x0 + (x1 - x0) * t + ox * offset, y0 + (y1 - y0) * t + oy * offset))
    return points + [end]


def crack(start, end, roughness, rng, depth=6):
    """A natural fracture path by midpoint displacement between two points."""
    points = [start, end]
    scale = roughness
    for _ in range(depth):
        refined = [points[0]]
        for (x0, y0), (x1, y1) in zip(points, points[1:]):
            length = math.hypot(x1 - x0, y1 - y0) or 1
            offset = rng.uniform(-scale, scale)
            refined += [((x0 + x1) / 2 - (y1 - y0) / length * offset,
                         (y0 + y1) / 2 + (x1 - x0) / length * offset), (x1, y1)]
        points, scale = refined, scale * 0.55
    return points


def ink_cut(image, path, width, ink):
    """Outline both sides of a cut by inking a stroke straddling it."""
    stroke = Image.new("L", image.size, 0)
    ImageDraw.Draw(stroke).line(path, fill=255, width=width * 2, joint="curve")
    for x, y in path:  # Round the stroke's corners so the teeth stay sharp but even.
        ImageDraw.Draw(stroke).ellipse((x - width, y - width, x + width, y + width), fill=255)
    stroke = ImageChops.multiply(stroke, image.getchannel("A"))
    layer = Image.new("RGBA", image.size, ink + (0,))
    layer.putalpha(stroke)
    return Image.alpha_composite(image, layer)


def side(image, path, direction=None, corners=()):
    """The part of `image` on one side of the open polyline `path`.

    The side is closed either by pushing both ends far along `direction` or
    through explicit `corners`, listed from the path's end back to its start.
    """
    if direction:
        far = 20000
        dx, dy = direction
        corners = [(path[-1][0] + dx * far, path[-1][1] + dy * far),
                   (path[0][0] + dx * far, path[0][1] + dy * far)]
    polygon = list(path) + list(corners)
    mask = Image.new("L", image.size, 0)
    ImageDraw.Draw(mask).polygon(polygon, fill=255)
    piece = image.copy()
    piece.putalpha(ImageChops.multiply(image.getchannel("A"), mask))
    return piece


def assemble(size, pieces, margin):
    """Place (piece, pivot, degrees counter-clockwise, (dx, dy)) on one canvas."""
    width, height = size
    canvas = Image.new("RGBA", (width + margin * 2, height + margin * 2), (0, 0, 0, 0))
    for piece, (px, py), degrees, (dx, dy) in pieces:
        padded = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
        padded.paste(piece, (margin, margin))
        moved = padded.rotate(degrees, Image.Resampling.BICUBIC, center=(px + margin, py + margin),
                              translate=(dx, dy))
        canvas = Image.alpha_composite(canvas, moved)
    return canvas.crop(canvas.getchannel("A").point(lambda a: 255 if a > 8 else 0).getbbox())


def extend(path, distance):
    """Lengthen an open polyline at both ends so cuts run past the artwork."""
    def push(a, b):
        length = math.hypot(a[0] - b[0], a[1] - b[1])
        return (a[0] + (a[0] - b[0]) / length * distance, a[1] + (a[1] - b[1]) / length * distance)
    return [push(path[0], path[1])] + path + [push(path[-1], path[-2])]


def snap_shaft(name, butt, tip, at, splinter, step, width, ink, head_turn, butt_turn, gap, seed):
    """Break a long weapon across its axis, turning the two halves apart."""
    rng = random.Random(seed)
    image = load(name, (round(butt[0] + (tip[0] - butt[0]) * at), round(butt[1] + (tip[1] - butt[1]) * at)))
    length = math.hypot(tip[0] - butt[0], tip[1] - butt[1])
    ux, uy = (tip[0] - butt[0]) / length, (tip[1] - butt[1]) / length
    nx, ny = -uy, ux
    cx, cy = butt[0] + (tip[0] - butt[0]) * at, butt[1] + (tip[1] - butt[1]) * at
    span = 220
    path = jagged((cx - nx * span, cy - ny * span), (cx + nx * span, cy + ny * span),
                  step, splinter, rng, along=(ux, uy))
    path = extend(path, 400)
    image = ink_cut(image, path, width, ink)
    head = side(image, path, (ux, uy))
    rest = side(image, path, (-ux, -uy))
    return assemble(image.size, [
        (rest, (cx, cy), butt_turn, (-ux * gap, -uy * gap)),
        (head, (cx, cy), head_turn, (ux * gap, uy * gap)),
    ], margin=1200)


def broken_spear():
    # The ash shaft splinters: long fibres, pieces thrown to quite different angles.
    return snap_shaft("spear", butt=(840, 3460), tip=(2593, 184), at=0.47, splinter=95, step=16,
                      width=9, ink=(43, 42, 53), head_turn=-38, butt_turn=14, gap=260, seed=3)


def broken_sword():
    # Bronze snaps with a short, coarse break; the tip spins away.
    return snap_shaft("sword", butt=(1206, 2272), tip=(2604, 122), at=0.5, splinter=45, step=34,
                      width=9, ink=(43, 42, 53), head_turn=-42, butt_turn=8, gap=230, seed=7)


def broken_shield():
    """Split the shield down the middle along a line about 38 degrees off vertical."""
    rng = random.Random(11)
    image = load("shield-only", (540, 140))
    centre = (535, 690)
    angle = math.radians(38)
    ux, uy = math.sin(angle), -math.cos(angle)
    start = (centre[0] - ux * 900, centre[1] - uy * 900)
    end = (centre[0] + ux * 900, centre[1] + uy * 900)
    path = crack(start, end, 70, rng, depth=7)
    image = ink_cut(image, path, 6, (8, 6, 2))
    nx, ny = -uy, ux
    first = side(image, path, (nx, ny))
    second = side(image, path, (-nx, -ny))
    return assemble(image.size, [
        (first, centre, -9, (nx * 70, ny * 70)),
        (second, centre, 7, (-nx * 70, -ny * 70)),
    ], margin=400)


def broken_helmet():
    """Crack the bronze: the face guard breaks away, the horsehair plume stays whole."""
    rng = random.Random(5)
    image = load("helmet", (450, 600))
    ink = (0, 0, 0)
    # Across the gap above the brim (clear of the plume), then down through the bronze.
    fracture = crack((245, 470), (300, 650), 22, rng) + crack((300, 650), (330, 760), 14, rng)[1:]
    path = [(-200, 452), (245, 452)] + fracture + [(332, 1300)]
    image = ink_cut(image, path, 5, ink)
    # A hairline continues from the break into the bowl, as bronze tears rather than shatters.
    fissure = crack((290, 600), (470, 690), 26, rng)
    stroke = Image.new("L", image.size, 0)
    ImageDraw.Draw(stroke).line(fissure, fill=255, width=9, joint="curve")
    layer = Image.new("RGBA", image.size, ink + (0,))
    layer.putalpha(ImageChops.multiply(stroke, image.getchannel("A")))
    image = Image.alpha_composite(image, layer)
    face = side(image, path, corners=[(-200, 1300)])
    rest = side(image, path, corners=[(2000, 1300), (2000, -200), (-200, -200)])
    return assemble(image.size, [
        (rest, (300, 700), 0, (0, 0)),
        (face, (300, 760), 16, (-70, 60)),
    ], margin=300)


def components(mask, min_size):
    """The 4-connected regions of a boolean numpy mask with at least `min_size` pixels."""
    labels = np.zeros(mask.shape, int)
    keep = np.zeros(mask.shape, bool)
    height, width = mask.shape
    for label, (y0, x0) in enumerate(zip(*np.nonzero(mask)), 1):
        if labels[y0, x0]:
            continue
        labels[y0, x0] = label
        stack, region = [(y0, x0)], []
        while stack:
            y, x = stack.pop()
            region.append((y, x))
            for ny, nx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= ny < height and 0 <= nx < width and mask[ny, nx] and not labels[ny, nx]:
                    labels[ny, nx] = label
                    stack.append((ny, nx))
        if len(region) >= min_size:
            keep[tuple(np.array(region).T)] = True
    return keep


def fist(scale=4, output=2):
    """Re-crop the raised fist from the full illustration as crisp flat shapes.

    The source has a soft red shadow, grey fringes and a broken white halo
    that turn to blur when the fist is printed small. Each pixel is snapped to
    the illustration's black, red or white, the halo and stray marks are
    dropped, and each colour's outline is smoothed at `scale` times the source
    resolution before saving at `output` times.
    """
    pixels = np.array(Image.open(ART / "fist.png").convert("RGBA").crop((1005, 315, 1325, 660))).astype(int)
    red, green, opaque = pixels[..., 0], pixels[..., 1], pixels[..., 3] > 0
    dark = components(opaque & (green < 80), 400)
    # Close the dark shape with a round brush: grow it, then shrink it back.
    grown = Image.fromarray((dark * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(4)).point(lambda v: 255 if v > 12 else 0)
    closed = grown.filter(ImageFilter.GaussianBlur(4)).point(lambda v: 255 if v > 243 else 0)
    # Fill holes: whatever the outside can't reach is enclosed too.
    outside = Image.new("L", (closed.width + 2, closed.height + 2), 0)
    outside.paste(closed, (1, 1))
    ImageDraw.floodfill(outside, (0, 0), 128)
    enclosed = np.array(outside)[1:-1, 1:-1] != 128
    regions = {
        (100, 8, 9): dark & (red > 70),
        (6, 8, 8): dark & (red <= 70),
        # The gaps between the fingers, but not the detached halo outside them.
        (255, 255, 255): enclosed & ~dark,
    }
    size = (pixels.shape[1] * scale, pixels.shape[0] * scale)
    result = Image.new("RGBA", size, (0, 0, 0, 0))
    for colour, region in regions.items():
        mask = Image.fromarray((region * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1))
        mask = mask.resize(size, Image.Resampling.BICUBIC).point(lambda v: 255 if v >= 128 else 0)
        layer = Image.new("RGBA", size, colour + (255,))
        result.paste(layer, (0, 0), mask)
    result = result.crop(result.getchannel("A").getbbox())
    return result.resize((result.width * output // scale, result.height * output // scale), Image.Resampling.LANCZOS)


def main():
    outputs = {
        "broken-spear": broken_spear, "broken-sword": broken_sword,
        "broken-shield": broken_shield, "broken-helmet": broken_helmet,
        "crushing-blow-die": fist,
    }
    for name, build in outputs.items():
        build().save(ART / f"{name}.png", optimize=True)
        print(f"wrote art/{name}.png")


if __name__ == "__main__":
    main()
