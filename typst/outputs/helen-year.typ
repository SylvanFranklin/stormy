#import "../lib/utils.typ": *
#import "../lib/print-config.typ": print-config
#import "../lib/card-title.typ": card-title
#import "../lib/helens.typ": helen-token, helen-face-art

#let card-width = 2.5in
#let card-height = 3.5in
#let cards-per-page = 9
#let blank-card = block(width: card-width, height: card-height)
#let mode = print-config.helen-year-mode

// The sheet predates the current artwork naming scheme. Keep its intended art
// choices explicit so a missing replacement fails at compile time.
#let art-aliases = (
  "ship-orange": "ship-yellow",
  willing: "loving",
  unwilling: "loving2",
  agauos: "helen-with-hands-over-eyes",
)

// Art drawn at a set size and placed against the top of the art area.
// Unwilling keeps the size it had when centered.
#let top-art = (
  willing: (dy: 0.72in, size: (height: 1.6in)),
  unwilling: (dy: 0.78in, size: (width: 1.9in)),
)

// Gold of the Year card frame (helen-year-navy).
#let frame-gold = rgb("#FCC95F")

// The side the Phantom and the real Helen tokens share, shown turning over:
// face up is upright, face down is the same side turned 180 degrees.
#let helen-turn(from-up) = {
  let token = scale(44%, reflow: true, helen-token(helen-face-art("Helen with Hands Over Eyes")))
  let up = token
  let down = rotate(180deg, token)
  let arrow = cetz.canvas({
    import cetz.draw: *
    line((0, 0), (0.38in, 0), stroke: 2pt + colors.winter, mark: (end: ">", fill: colors.winter))
  })
  block(width: 2in, fill: frame-gold.transparentize(55%), inset: (y: 4pt), align(center, grid(
    columns: 3,
    column-gutter: 0.1in,
    align: horizon,
    ..if from-up { (up, arrow, down) } else { (down, arrow, up) },
  )))
}

#let resolve-art(name) = {
  let key = art-slug(name)
  return art-aliases.at(key, default: key)
}

// The master sheet's ship colors predate the web season palette.
#let season-ships = (
  summer: "ship-yellow",
  autumn: "ship-red",
  winter: "ship-blue",
  spring: "ship-green",
)

#let parse-count(value) = {
  if value == "" { return 0 }
  return int(float(value))
}

#let title-size(title) = {
  if title.len() > 16 { return 17pt }
  if title.len() > 11 { return 20pt }
  return 24pt
}

#let helen-year-card(info) = {
  let has-text = info.text.trim() != ""
  let art-height = if has-text { 1.55in } else { 2.25in }
  let season = lower(info.name.trim())
  let season-art = season-ships.at(season, default: none)
  let is-escape = art-slug(info.art) == "escape"

  block(width: card-width, height: card-height, clip: true)[
    #studio-info(
      name: info.name,
      component: "Year card",
      art: if season-art != none { season-art } else { resolve-art(info.art) },
      frame: "helen-year-navy",
    )
    #place(center + horizon, image(art-path("helen-year-navy"), width: card-width, height: card-height))
    #place(center + top, dy: 0.34in, text(
      font: "Libertinus Serif",
      size: title-size(info.name),
      fill: if season-art != none { colors.at(season) } else { colors.winter },
      info.name,
    ))
    #let top-size = if season-art == none { top-art.at(art-slug(info.art), default: none) }
    #if top-size != none {
      place(center + top, dy: top-size.dy, image(art-path(resolve-art(info.art)), ..top-size.size))
    } else {
      place(center + top, dy: 0.78in, image(
        art-path(if season-art != none { season-art } else { resolve-art(info.art) }),
        width: if is-escape { 2.14in } else { 1.9in },
        height: if is-escape { 1.6in } else { art-height },
        fit: "contain",
      ))
    }
    #if season-art == none and art-slug(info.art) in ("willing", "unwilling") {
      place(center + top, dy: 2.42in, helen-turn(art-slug(info.art) == "unwilling"))
    }
    #if has-text {
      let fill = if season-art != none {
        colors.at(season).transparentize(75%)
      } else if is-escape {
        rgb("#81B0E3")
      } else {
        frame-gold.transparentize(55%)
      }
      place(center + top, dy: 2.42in, block(
        width: 2in,
        height: 0.70in,
        fill: fill,
        inset: (x: 4pt, y: 3pt),
      )[
        #set text(size: 9pt, hyphenate: false)
        #set par(justify: true, leading: 0.64em)
        #info.text.trim().replace("Trial Combat", "Trial Combat")
      ])
    }
  ]
}

#let helen-year-back = block(width: card-width, height: card-height, clip: true)[
  #studio-info(name: "Year back", component: "Year card back", art: "helen", frame: "helen-year-navy")
  #place(center + horizon, image(art-path("helen-year-navy"), width: card-width, height: card-height))
  #card-title("Year", fill: colors.winter, top-offset: 0.40in, size: 30pt)
  #place(center + horizon, dy: 0.12in, image(
    art-path("helen"),
    width: 1.55in,
    height: 1.9in,
    fit: "contain",
  ))
]

#let rows = csv("../../data/helen-year-deck.csv", row-type: dictionary)
#let cards = ()
#for row in rows {
  let info = (
    name: row.at("NAME", default: ""),
    art: row.at("ART", default: ""),
    text: row.at("TEXT", default: ""),
  )
  cards += (info,) * parse-count(row.at("COUNT", default: "0"))
}

#let pad(items) = {
  let remainder = calc.rem(items.len(), cards-per-page)
  if remainder == 0 { return items }
  return (..items, ..(blank-card,) * (cards-per-page - remainder))
}

#let mirrored(items) = {
  let result = ()
  for row in items.chunks(3) {
    for column in range(3) {
      result.push(row.at(2 - column, default: blank-card))
    }
  }
  return result
}

#let grid-page(items) = page(align(center + horizon, grid(
  rows: 3,
  columns: 3,
  gutter: 0pt,
  ..items,
)))

#if mode == "cards" {
  set page(width: card-width, height: card-height, margin: 0in)
  cards.map(info => page(align(center + horizon, helen-year-card(info)))).join()
} else if mode == "card-back" {
  set page(width: card-width, height: card-height, margin: 0in)
  page(align(center + horizon, helen-year-back))
} else {
  set page(width: 8.5in, height: 11in, margin: 0in)
  let fronts = pad(cards.map(helen-year-card))
  let backs = pad(cards.map(_ => helen-year-back))
  for indexes in range(fronts.len()).chunks(cards-per-page) {
    grid-page(indexes.map(index => fronts.at(index)))
    grid-page(mirrored(indexes.map(index => backs.at(index))))
  }
}
