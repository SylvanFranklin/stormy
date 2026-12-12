#import "../lib/utils.typ": *
#import "../lib/print-config.typ": print-config
#import "../lib/card-title.typ": card-title

#let card-width = 2.5in
#let card-height = 3.5in
#let cards-per-page = 9
#let blank-card = block(width: card-width, height: card-height)
#let mode = print-config.combat-card-mode

#let art-aliases = (
  disarm: "swords",
  bull: "delaybull",
  "new-weapon": "sword",
  "new-spear": "spear",
  "uncommon-spear": "fancy-spear",
  "time-out": "allied",
  swirls: "mazetokenblue",
  fist: "fist",
  "boastful-prayer": "sea-sacrifice",
  "fancy-spear-rotated": "fancy-spear",
  shieldandspear: "shield",
  breastplate: "thorax-common",
)

#let missing-art-by-card = (
  "huge-rock": "rock",
  "massive-boulder": "boulder",
  "lion-s-fury": "lion",
)

#let preferred-art-by-card = (
  disarm: "disarm",
  "epic-taunt": "epic-taunt",
)

#let resolve-art(name, art) = {
  let name-key = art-slug(name)
  let preferred = preferred-art-by-card.at(name-key, default: none)
  if preferred != none {
    return preferred
  }
  let key = art-slug(art)
  if key == "need" {
    return missing-art-by-card.at(art-slug(name))
  }
  return art-aliases.at(key, default: key)
}

#let parse-count(value) = {
  if value == "" { return 0 }
  return int(float(value))
}

#let combat-color(value) = {
  if lower(value.trim()) == "red" {
    return colors.combat.offensive
  }
  return colors.categories.knowledge-and-ritual
}

#let combat-border(value) = if lower(value.trim()) == "red" {
  "combat-red"
} else {
  "combat-blue"
}

#let title-size(title) = {
  if title.len() > 22 { return 14pt }
  if title.len() > 16 { return 16pt }
  if title.len() > 11 { return 19pt }
  return 22pt
}

#let copy-width = card-width - 0.5in
#let text-bottom = 3.12in
#let text-gap = 0.08in

#let combat-flavor(flavor, size: 6.5pt) = block(
  width: copy-width,
  fill: rgb("#E9CF9F"),
  inset: (x: 4pt, y: 3pt),
)[
  #set text(size: size, style: "italic")
  #set par(justify: true, leading: 0.64em)
  #show regex("\([^()]*\)"): it => text(style: "normal", str(it.text))
  #show regex("_[^_]*_"): it => text(style: "italic", str(it.text).replace("_", ""))
  #flavor
]

// Text box tint keyed to the card color, as on the season Year cards.
#let copy-fill(color) = if lower(color.trim()) == "red" {
  colors.combat.offensive.transparentize(75%)
} else {
  rgb("#81B0E3").transparentize(40%)
}

#let combat-copy(body, size: 9pt, fill: none) = block(width: copy-width, fill: fill, inset: (x: 4pt, y: 3pt))[
  #set text(size: size)
  #set par(justify: true, leading: 0.64em)
  #show regex(" \* "): it => [$times$]
  #body
]

#let resolve-combat-layout(info) = {
  let fallback = none
  let candidates = ((source: "primary", text: info.flavor), (source: "alt", text: info.alt-flavor))
  for art-height in (1.55in, 1.35in, 1.15in, 0.95in, 0.8in) {
    let body-top = 0.78in + art-height + 0.12in
    let available = text-bottom - body-top
    for size in (10pt, 9pt, 8pt, 7pt) {
      let body-height = measure(width: copy-width, combat-copy(info.instructions, size: size)).height
      if body-height <= available {
        let flavor-size = if size > 8pt { 6.5pt } else { 6pt }
        let base = (art-height: art-height, body-top: body-top, body-height: available,
          body-size: size, flavor-size: flavor-size, flavor-source: "none", flavor: "")
        if fallback == none { fallback = base }
        if candidates.all(candidate => candidate.text == "") { return base }
        for candidate in candidates {
          if candidate.text != "" {
            let height = measure(width: copy-width, combat-flavor(candidate.text, size: flavor-size)).height
            if body-height + text-gap + height <= available {
              return (..base, flavor-source: candidate.source, flavor: candidate.text)
            }
          }
        }
      }
    }
  }
  if fallback != none { return fallback }
  return (art-height: 0.8in, body-top: 1.7in, body-height: text-bottom - 1.7in,
    body-size: 7pt, flavor-size: 6pt, flavor-source: "none", flavor: "")
}

// The spear art is drawn on a diagonal; this turns its point straight up.
#let spear-tilt = 61.8deg
#let spear-ink = rgb("#2E2A33")

// Three spears fanned out from a shared crossing point.
#let spear-bundle(height) = {
  let size = height * 1.1
  let pivot = size * 0.22
  let spear(angle) = place(
    center + horizon,
    dx: pivot * calc.sin(angle),
    dy: pivot * (1 - calc.cos(angle)),
    rotate(spear-tilt - 90deg + angle, image(art-path("spear"), width: size, height: size)),
  )
  block(width: 1.9in, height: height)[
    #spear(-22deg)
    #spear(22deg)
    #spear(0deg)
  ]
}

// The spear turned on its side and in flight, trailing speed streaks.
#let hurled-spear(height) = {
  let size = calc.min(1.35in, height * 1.6)
  let streak(x, y, length, weight) = place(left + horizon, dx: x + 0.05in, dy: y + 0.06in, line(
    length: length,
    stroke: (paint: spear-ink.transparentize(25%), thickness: weight, cap: "round"),
  ))
  block(width: 1.9in, height: height, rotate(-8deg, block(width: 1.9in, height: height)[
    #place(center + horizon, dx: 0.3in, dy: 0.08in, rotate(spear-tilt, image(art-path("fancy-spear"), width: size, height: size)))
    #streak(0.12in, -0.1in, 0.36in, 1pt)
    #streak(0.0in, -0.03in, 0.52in, 1.4pt)
    #streak(0.16in, 0.04in, 0.38in, 1.3pt)
    #streak(0.08in, 0.11in, 0.28in, 1pt)
    #streak(0.3in, -0.16in, 0.16in, 0.8pt)
    #streak(0.32in, 0.17in, 0.14in, 0.8pt)
  ]))
}

#let combat-art(info, height) = {
  let key = art-slug(info.name)
  if key == "new-spear" { return spear-bundle(height) }
  if key == "hurl-spear" { return hurled-spear(height) }
  image(art-path(resolve-art(info.name, info.art)), width: 1.9in, height: height, fit: "contain")
}

#let combat-card(info) = context {
  let layout = resolve-combat-layout(info)
  block(width: card-width, height: card-height, clip: true)[
    #studio-info(
      name: info.name,
      component: "Combat card",
      art: resolve-art(info.name, info.art),
      frame: combat-border(info.color),
    )
    #place(center + horizon, image(art-path(combat-border(info.color)), width: card-width, height: card-height))
    #place(center + top, dy: 0.34in, block(width: 2.0in, align(center, text(
      font: "Libertinus Serif", size: title-size(info.name), fill: info.title-color, info.name,
    ))))
    #place(center + top, dy: 0.78in, combat-art(info, layout.art-height))
    #place(center + top, dy: layout.body-top, block(width: copy-width, height: layout.body-height)[
      #let flavor = if layout.flavor != "" { combat-flavor(layout.flavor, size: layout.flavor-size) } else { none }
      #let offset = if flavor == none { 0pt } else { measure(width: copy-width, flavor).height + text-gap }
      #place(bottom + left, dy: -offset, combat-copy(info.instructions, size: layout.body-size, fill: copy-fill(info.color)))
      #if flavor != none { place(bottom + center, flavor) }
    ])
  ]
}

#let debug-value(value) = if str(value) == "" { "—" } else { str(value) }
#let metadata-row(label, value) = (text(weight: "bold", label), text(debug-value(value)))
#let render-debug-combat(info) = page()[
  #grid(columns: (2.6in, 1fr), gutter: 12pt, align: (center + top, left + top),
    combat-card(info),
    [
      #set text(size: 7pt)
      #text(size: 10pt, weight: "bold", info.name)
      #v(5pt)
      #context {
        let layout = resolve-combat-layout(info)
        table(columns: (0.75in, 1fr), stroke: rgb("#AAAAAA"), inset: (x: 3pt, y: 2pt),
          ..metadata-row("name", info.name),
          ..metadata-row("count", info.count),
          ..metadata-row("color", info.color),
          ..metadata-row("art", info.art),
          ..metadata-row("resolved art", resolve-art(info.name, info.art)),
          ..metadata-row("art h pt", layout.art-height / 1pt),
          ..metadata-row("body size pt", layout.body-size / 1pt),
          ..metadata-row("flavor used", layout.flavor-source),
          ..metadata-row("body", info.instructions),
          ..metadata-row("flavor", info.flavor),
          ..metadata-row("alt", info.alt-flavor),
        )
      }
    ],
  )
]

#let combat-card-back = block(width: card-width, height: card-height, clip: true)[
  #studio-info(name: "Combat back", component: "Combat card back", art: "octopus", frame: "combat-blue, combat-red")
  #place(top + left, block(width: card-width, height: card-height / 2, clip: true)[
    #place(top + left, image(art-path("combat-blue"), width: card-width, height: card-height))
  ])
  #place(bottom + left, block(width: card-width, height: card-height / 2, clip: true)[
    #place(top + left, dy: -card-height / 2, image(art-path("combat-red"), width: card-width, height: card-height))
  ])
  #card-title("Trial Combat", fill: colors.combat.offensive, top-offset: 0.40in, size: 19pt)
  #place(center + horizon, dy: 0.10in, image(
    art-path("octopus"),
    width: 1.8in,
    height: 1.8in,
    fit: "contain",
  ))
]

#let rows = csv("../../data/combat-cards.csv", row-type: dictionary)
#let cards = ()
#let unique-cards = ()
#for row in rows {
  let info = (
    name: row.at("NAME", default: "").trim(),
    art: row.at("ART", default: "").trim(),
    instructions: row.at("TEXT", default: "").trim(),
    count: parse-count(row.at("COUNT", default: "0")),
    color: row.at("BACKGROUND COLOR", default: "blue").trim(),
    flavor: row.at("FLAVOR-TEXT", default: row.at("FLAVOR", default: "")).trim(),
    alt-flavor: row.at("ALT-FLAVOR", default: "").trim(),
    title-color: combat-color(row.at("BACKGROUND COLOR", default: "blue")),
  )
  if info.name != "" { unique-cards.push(info) }
  cards += (info,) * info.count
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

#if mode == "grid" or mode == "preview" {
  let display-cards = (..cards.map(combat-card), combat-card-back)
  let columns = calc.max(1, calc.ceil(display-cards.len() / 5))
  set page(width: card-width * columns, height: card-height * 5, margin: 0pt)
  grid(columns: columns, gutter: 0pt, ..display-cards)
} else if mode == "debug" {
  set page(width: 8.5in, height: 4.5in, margin: (x: 0.25in, y: 0.5in))
  unique-cards.map(render-debug-combat).join()
  page()[#combat-card-back]
} else if mode == "cards" {
  set page(width: card-width, height: card-height, margin: 0in)
  cards.map(info => page(align(center + horizon, combat-card(info)))).join()
} else if mode == "card-back" {
  set page(width: card-width, height: card-height, margin: 0in)
  page(align(center + horizon, combat-card-back))
} else {
  set page(width: 8.5in, height: 11in, margin: 0in)
  let fronts = pad(cards.map(combat-card))
  let backs = pad(cards.map(_ => combat-card-back))
  for indexes in range(fronts.len()).chunks(cards-per-page) {
    grid-page(indexes.map(index => fronts.at(index)))
    grid-page(mirrored(indexes.map(index => backs.at(index))))
  }
}
