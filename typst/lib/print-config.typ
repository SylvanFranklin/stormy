// Central output-mode defaults. CLI inputs still override these values, e.g.
// typst compile --root . --input theme-mode=grid typst/outputs/theme.typ /tmp/theme.pdf

#import "colors.typ": colors

#let defaults = (
  gift-mode: "print",
  weapon-mode: "print",
  sticker-mode: "print",
  theme-mode: "grid",
  voyage-mode: "grid",
  hospitality-mode: "grid",
  helen-year-mode: "print",
  combat-card-mode: "grid",
  damage-count: "19",
  swept-count: "19",
)

#let input-value(key) = sys.inputs.at(key, default: defaults.at(key))
#let input-int(key) = int(input-value(key))

#let print-config = (
  gift-mode: input-value("gift-mode"),
  weapon-mode: input-value("weapon-mode"),
  sticker-mode: sys.inputs.at(
    "sticker-mode",
    default: sys.inputs.at("gift-mode", default: defaults.sticker-mode),
  ),
  theme-mode: input-value("theme-mode"),
  voyage-mode: input-value("voyage-mode"),
  hospitality-mode: input-value("hospitality-mode"),
  helen-year-mode: input-value("helen-year-mode"),
  combat-card-mode: input-value("combat-card-mode"),
  damage-count: input-int("damage-count"),
  swept-count: input-int("swept-count"),
)
