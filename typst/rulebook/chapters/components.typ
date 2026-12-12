#import "../graphics.typ": game-figure
#import "../../lib/web-palette.typ": web-palette

#let assets = "/web/public/assets/"
#let cards = "/web/public/cards/"
#let tokens = assets + "tokens/"
#let gifts = "/web/public/gifts-v2/"
#let player-colors = ("red", "green", "blue", "yellow")

#let item(label, art, height: 15mm) = align(center)[
  #block(width: 100%, height: height, below: 2pt, align(center + horizon, art))
  #text(size: 9.5pt, label)
]

#let overlap(pieces, width, height, step, rise: 0mm) = {
  let gaps = pieces.len() - 1
  box(width: width + gaps * step, height: height + gaps * rise)[
    #for (i, piece) in pieces.enumerate() {
      place(top + left, dx: i * step, dy: (gaps - i) * rise, piece)
    }
  ]
}

#let token-art(folder, file, label, size) = image(
  folder + file,
  width: size,
  height: size,
  fit: "contain",
  alt: label,
)

#let player-token-row(kind, label) = player-colors.map(color => token-art(
  tokens, kind + "-" + color + ".webp", color + " " + label, 13mm,
))

#let player-stack(pieces, step: 6mm) = overlap(pieces, 13mm, 13mm, step)

#let card-stack(label, quantity, files) = {
  let width = 20.5mm
  let height = 1.4 * width
  let pieces = files.enumerate().map(((i, file)) => image(
    cards + file,
    width: width,
    height: height,
    fit: "contain",
    alt: if i == files.len() - 1 { label },
  ))
  item([#label \ *×#quantity*], overlap(pieces, width, height, 1.5mm, rise: 2mm), height: 38mm)
}

#let section-label(label) = block(width: 100%, above: 16pt, below: 5pt, grid(
  columns: (auto, 1fr),
  gutter: 5pt,
  align: horizon,
  text(size: 10pt, weight: "bold", label),
  line(length: 100%, stroke: 0.5pt + web-palette.ui.ink-muted),
))

#let cube(color) = box(width: 8.4mm, height: 9.6mm)[
  #polygon(
    fill: color, stroke: none,
    (0mm, 2.4mm), (4.2mm, 0mm), (8.4mm, 2.4mm),
    (8.4mm, 7.2mm), (4.2mm, 9.6mm), (0mm, 7.2mm),
  )
  #place(top + left, polygon(
    fill: color.lighten(24%), stroke: none,
    (0mm, 2.4mm), (4.2mm, 0mm), (8.4mm, 2.4mm), (4.2mm, 4.8mm),
  ))
  #place(top + left, polygon(
    fill: color.darken(22%), stroke: none,
    (4.2mm, 4.8mm), (8.4mm, 2.4mm), (8.4mm, 7.2mm), (4.2mm, 9.6mm),
  ))
]

// Face colors and pip spacing follow the web game's differential roll.
#let standard-die(pips) = box(
  width: 12mm,
  height: 12mm,
  fill: rgb("#f9f3e4"),
  stroke: 0.25mm + rgb("#b5a98f"),
)[
  #place(bottom + center, dy: -0.125mm, rect(width: 11.75mm, height: 0.75mm, fill: rgb("#cbbca1"), stroke: none))
  #for (x, y) in pips {
    place(top + left, dx: x * 1mm, dy: y * 1mm, circle(radius: 1.1mm, fill: web-palette.detail.die-ink, stroke: none))
  }
]

#let shared-tokens(folder, step: 10mm, ..examples) = overlap(
  examples.pos().map(((file, label)) => token-art(folder, file, label, 22mm)),
  22mm, 22mm, step,
)

#pagebreak(weak: true)

= Components

// Quantities follow the base-game inventory in typst/production/print-on-demand.typ.
#grid(
  columns: (1.12fr, 1fr),
  gutter: 5mm,
  align: center + horizon,
  {
    set figure(gap: 3pt)
    set text(size: 9pt)
    show image: art => box(stroke: 0.5pt + black, art)
    [#game-figure(
      assets + "board.png",
      [Game board],
      alt: "Map of the eastern Mediterranean with sea routes and palace sites.",
    ) <game-board>]
  },
  item([Ship boards *×4*], grid(
    columns: (1fr, 1fr),
    column-gutter: 2mm,
    ..player-colors.map(color => image(
      assets + "ship-sheets/" + color + ".webp",
      height: 24mm,
      width: 100%,
      fit: "contain",
      alt: color + " ship board",
    )),
  ), height: 50mm),
)

#section-label([Player pieces])

#grid(
  columns: (1fr,) * 4,
  gutter: 2mm,
  item([Ship tokens \ *×4*], player-stack(player-token-row("ship", "ship token"))),
  item([Sacked Palace / Allied \ *×20*], player-stack((
    ..player-token-row("sacked", "Sacked Palace marker"),
    player-token-row("ally", "Allied reverse").last(),
  ))),
  item([Fame markers \ *×12*], player-stack((
    ..player-token-row("fame", "Fame marker"),
    token-art("/typst/rulebook/assets/", "fame-red-back.webp", "15 Fame reverse", 13mm),
  ), step: 4.5mm)),
  item([Region-visited cubes \ *×32*], overlap(
    ("#bf404b", "#388453", "#3e87bc", "#e5b526").map(hex => cube(rgb(hex))),
    8.4mm, 9.6mm, 7mm,
  )),
)

#section-label([Cards])

#grid(
  columns: (1fr,) * 6,
  gutter: 2mm,
  card-stack("Voyage", 48, (
    "voyage/back-winter.webp",
    "voyage/back-autumn.webp",
    "voyage/back-summer.webp",
    "voyage/back-spring.webp",
    "voyage/017-spring-01.webp",
  )),
  card-stack("Year", 22, ("helen-year/back.webp", "helen-year/004-spring.webp")),
  card-stack("Theme", 52, ("theme/back.webp", "theme/020-shifting-wind.webp")),
  card-stack("Hospitality", 36, ("hospitality/back.webp", "hospitality/001-expert-healer.webp")),
  card-stack("Delay", 8, ("voyage/delay-back.webp", "voyage/delay.webp")),
  card-stack("Sequence of Play", 4, ("sequence-of-play.webp", "sequence-of-play.webp")),
)

#section-label([Shared pieces])

#grid(
  columns: (1fr,) * 3,
  column-gutter: 3mm,
  row-gutter: 6mm,
  item([Gifts *×84*], shared-tokens(
    gifts,
    ("045-front.webp", "Uncommon Spear"),
    ("013-front.webp", "Nepenthe"),
    ("047-back.webp", "Sea People reverse"),
    ("047-front.webp", "Copper Ingot"),
  ), height: 23mm),
  item([Helen *×1* · Phantoms *×13*], shared-tokens(
    tokens,
    ("helen-back.webp", "Common back"),
    ("helen-illusion.webp", "Phantom"),
    ("helen-helen.webp", "Helen"),
  ), height: 23mm),
  item([Damage / Swept *×32*], shared-tokens(
    tokens,
    ("damage-light.webp", "Light Damage"),
    ("damage-medium.webp", "Medium Damage"),
    ("damage.webp", "Heavy Damage"),
    ("swept.webp", "Swept"),
  ), height: 23mm),
  item([Experts *×7*], shared-tokens(
    "/web/public/experts/",
    step: 5.4mm,
    ("expert-helmsman.webp", "Expert Helmsman"),
    ("famous-singer.webp", "Famous Singer"),
    ("chief-herald.webp", "Chief Herald"),
    ("master-archer.webp", "Master Archer"),
    ("fugitive-diviner.webp", "Fugitive Diviner"),
    ("master-navigator.webp", "Master Navigator"),
    ("expert-healer.webp", "Expert Healer"),
  ), height: 23mm),
  grid(
    columns: (1fr, 1fr),
    gutter: 2mm,
    item([Storm marker *×1*], token-art(tokens, "storm.webp", "Storm marker", 22mm), height: 23mm),
    item([Hidden marker], token-art(tokens, "hidden-square.webp", "Hidden marker", 22mm), height: 23mm),
  ),
  item([Six-sided dice *×2*], [
    #standard-die(((2, 2), (4.9, 4.9), (7.8, 7.8)))
    #h(3.5mm)
    #standard-die(((2, 2), (7.8, 2), (2, 7.8), (7.8, 7.8)))
  ], height: 23mm),
)

#pagebreak(weak: true)
