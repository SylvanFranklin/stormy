#import "colors.typ": colors

// Every hero, in the row order of data/heros.csv. `color` names the ship art
// (typst/assets/art/ship-COLOR.png) and the web seat; `key` names the palette entry
// in colors.typ; `symbol` is the hero's emblem in art-low-res, from the hero ship
// cards, turned clockwise by the optional `symbol-turn` and moved down by the optional `symbol-drop` (a share of its size). `playable` heroes are in the web game; a hero that is not has a sheet and colors only.
#let heroes = (
  (name: "Odysseus", key: "odysseus", color: "red", symbol: "octopus", playable: true),
  (name: "Menelaos", key: "menelaos", color: "green", symbol: "menelaos-mask", playable: true),
  (name: "Talthybius", key: "talthybius", color: "blue", symbol: "talthybius", playable: true),
  (name: "Paris", key: "paris", color: "yellow", symbol: "lyre", playable: true),
  (name: "Agapenor", key: "agapenor", color: "purple", symbol: "doubleaxe", playable: true),
  (name: "Teukros", key: "teukros", color: "olive", symbol: "swords", playable: true),
  (name: "Dmetor", key: "dmetor", color: "wine", symbol: "shield", playable: true),
)

#let hero-by-color(color) = heroes.find(hero => hero.color == color)
#let hero-colors(hero) = colors.at(hero.key)

// The hero's emblem, or a dashed placeholder until its art exists.
#let hero-symbol(hero, size: 0.5in) = if hero.symbol != none {
  move(dy: size * hero.at("symbol-drop", default: 0%), rotate(hero.at("symbol-turn", default: 0deg), image("../../art-low-res/" + hero.symbol + ".png", width: size, height: size, fit: "contain")))
} else {
  box(width: size, height: size, radius: 50%, stroke: (thickness: 1.5pt, paint: hero-colors(hero).dark, dash: "dashed"),
    align(center + horizon, text(size: size * 0.55, weight: "bold", fill: hero-colors(hero).dark, "?")))
}
