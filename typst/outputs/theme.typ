#import "../lib/utils.typ": *;
#import "../lib/print-config.typ": print-config
#import "../lib/card-title.typ": card-title
#import "../lib/helens.typ": helen-token
#import "../lib/gift-tokens.typ": gift-category-color

#set text(font: "Damascus")

#let row-args = arguments(
  category: "",
  name: "NULL",
  count: 1,
  theme-cost: 0,
  play-when: "VOYAGE",
  body-text: "null",
  body-text-2: "",
  play-when-2: "",
  flavor-text: "null",
  alt-flavor: "",
  art-name: "theme",
  copy-index: 0,
)

#let from-die = counter("from-die")
#let to-die = counter("to-die")
#context { to-die.update(1) }

#let parse-count(value) = {
  if value == "" {
    return 0
  }
  return int(float(value))
}

#let parse-cost(value) = {
  if value == "" {
    return 0
  }
  return int(float(value))
}

#let theme-art-overrides = (
  "zeus": "storm-god-strikes",
  "aphrodite": "aphroditeclassic",
  "kinyras": "kinyras-no-background",
  "hermes": "hermesclassic",
  "poseidon": "poseidonclassic",
  "eidothea": "proteus",
  "hera": "sea-gods-favor",
  "night-attack": "night-raid",
  "restful-night": "night-voyage",
  "leviathan": "kraken",
  "dioskouroi": "dioskouri",
  "fair-wind-and-smooth-seas": "shifting-wind",
  "contributions": "begging-off",
  "master-shipwork": "mastership",
  "repairs-at-sea": "disguise",
  "repairs-en-route": "disguise",
  "piracy": "pirate",
  "stormy-seas": "storm",
  "pirate-horde": "pirate-camp",
  "terracotta-fleet": "hermesclassic",
)

#let theme-art-name(name) = {
  let trimmed = name.trim()
  return theme-art-overrides.at(art-slug(trimmed), default: trimmed)
}

#let row-value(row, keys) = {
  for key in keys {
    let value = row.at(key, default: none)
    if value != none {
      return value
    }
  }
  return ""
}

#let theme-art-values(value, fallback) = {
  if art-slug(fallback) == "international-style" {
    return ("ebony",)
  }
  if art-slug(fallback) == "storm-reverses" {
    return ("huge-wave",)
  }
  if art-slug(fallback) == "military-aid" {
    return ("throwingships",)
  }
  if art-slug(fallback) == "diplomatic-marriage" {
    return ("princess-token",)
  }
  if art-slug(fallback) in ("sea-peoples-raid", "switching-sides") {
    return ("sea-people1", "sea-people2", "sea-people3")
  }
  let source = if value == "" { fallback } else { value }
  let names = source.split(",").map(name => theme-art-name(name)).filter(name => name != "")
  if names.len() == 0 {
    return ("theme",)
  }
  return names
}

#let parse-theme-row(row) = (
  category: row-value(row, ("CATEGORY", "CATEGORY (INACTIVE)", "category")),
  name: row-value(row, ("NAME", "name")),
  count: parse-count(row-value(row, ("COUNT", "count"))),
  theme-cost: parse-cost(row-value(row, ("THEME-COST", "theme-cost"))),
  play-when: row-value(row, ("PLAY-WHEN", "play-when", "SCHEDULE", "schedule", "CATEGORY", "category")),
  body-text: row-value(row, ("BODY-TEXT", "body-text")),
  body-text-2: row-value(row, ("BODY-TEXT-2", "body-text-2")),
  play-when-2: row-value(row, ("SCHEDULE-2", "schedule-2")),
  flavor-text: row-value(row, ("FLAVOR-TEXT", "flavor-text", "flavor")),
  alt-flavor: row-value(row, ("ALT-FLAVOR", "alt-flavor")),
  art-name: row-value(row, ("ART", "art")),
  copy-index: 0,
)

#let debug-value(value) = {
  if value == "" {
    return "—"
  }
  return str(value)
}

#let metadata-row(label, value) = (
  text(weight: "bold", label),
  text(debug-value(value)),
)

#let theme-card-width = 2.5in
#let theme-card-height = 3.5in

#let theme-title-size(title) = {
  if title.len() > 28 {
    return 11pt
  }
  if title.len() > 20 {
    return 13pt
  }
  if title.len() > 13 {
    return 16pt
  }
  return 19pt
}

#let alliance-theme-names = (
  "famine-relief",
  "military-aid",
  "diplomatic-marriage",
)

#let is-alliance-theme(name) = alliance-theme-names.contains(art-slug(name))
#let is-alliance-category(category) = lower(category) == "alliance"

#let theme-title(title, fill: black) = text(size: theme-title-size(title), fill: fill, title)
#let theme-subtitle(title) = {
  let size = if title.len() > 18 { 10pt } else { 11pt }
  return text(size: size, title)
}

#let theme-copy-width = theme-card-width - 0.5in
#let theme-art-width = theme-card-width - 0.48in
#let theme-art-top = 0.72in
#let theme-text-bottom = 3.12in
#let theme-copy-gap = 0.12in
#let theme-text-gap = 0.08in
#let theme-subtitle-gap = 0.08in
#let theme-subtitle-height = 0.18in

#let theme-flavor(flavor, body-size: 9pt, flavor-size: 6.5pt) = block(
  width: theme-copy-width,
  fill: rgb("#E9CF9F"),
  inset: (x: 4pt, y: 3pt),
  breakable: false,
)[
  #set text(body-size)
  #set par(justify: true, leading: 0.64em)
  #set text(size: flavor-size, style: "italic")
  #show regex("\([^()]*\)"): it => text(style: "normal", str(it.text))
  #show regex("_[^_]*_"): it => text(style: "italic", str(it.text).replace("_", ""))
  #flavor
]

#let theme-copy(body, flavor: "", body-size: 9pt, flavor-size: 6.5pt) = block(
  width: theme-copy-width,
)[
  #set align(left)
  #set text(body-size)
  #set par(justify: true, leading: 0.64em)
  #show regex(" \* "): it => [$times$]
  #body
  #if flavor != "" [
    #v(theme-text-gap)
    #align(center, theme-flavor(flavor, body-size: body-size, flavor-size: flavor-size))
  ]
]

// Copies of a card cycle through its distinct flavor texts, so duplicate
// copies show alternate flavor; the remaining texts stay as fallbacks when the
// preferred one does not fit.
#let flavor-candidates(info) = {
  let candidates = ()
  for (source, value) in (("primary", info.flavor-text), ("alt", info.alt-flavor)) {
    let trimmed = value.trim()
    if trimmed != "" and candidates.all(candidate => candidate.text.trim() != trimmed) {
      candidates.push((source: source, text: value))
    }
  }
  if candidates.len() < 2 {
    return candidates
  }
  let start = calc.rem(info.at("copy-index", default: 0), candidates.len())
  return (..candidates.slice(start), ..candidates.slice(0, start))
}

#let is-sea-peoples-art(art-names) = (
  art-names.len() == 3
    and art-names.at(0) == "sea-people1"
    and art-names.at(1) == "sea-people2"
    and art-names.at(2) == "sea-people3"
)

#let art-height-candidates(art-names) = {
  if art-names == ("disguise",) {
    return (1.5in, 1.35in, 1.2in, 1in)
  }
  if art-names == ("princess-token",) {
    return (1.25in,)
  }
  if is-sea-peoples-art(art-names) {
    return (1.25in, 1.1in, 0.95in, 0.8in)
  }
  if art-names.len() > 2 {
    return (1.05in, 0.9in, 0.75in, 0.6in)
  }
  if art-names.len() > 1 {
    return (1.15in, 1in, 0.86in, 0.7in)
  }

  let art-height-at-width = measure(
    width: theme-art-width,
    image(width: theme-art-width, art-path(art-names.first())),
  ).height

  if art-height-at-width > theme-art-width * 1.45 {
    return (1.45in, 1.3in, 1.1in, 0.9in)
  }
  if art-height-at-width < theme-art-width * 0.75 {
    return (1in, 0.85in, 0.7in)
  }
  return (1.25in, 1.1in, 0.95in, 0.8in)
}

#let render-theme-art(art-names, art-height, copy-index: 0) = block(
  width: theme-art-width,
  height: art-height,
)[
  #if art-names == ("princess-token",) {
    place(center + horizon, helen-token(("daughter-of-kadashman-enlil-face", "daughter-of-mitanni-face").at(calc.rem(copy-index, 2))))
  } else if is-sea-peoples-art(art-names) {
    place(center + horizon, dx: -0.34in, image(height: art-height, fit: "contain", art-path("sea-people1")))
    place(center + horizon, dx: 0.34in, image(height: art-height, fit: "contain", art-path("sea-people3")))
    place(center + horizon, image(height: art-height + 0.08in, fit: "contain", art-path("sea-people2")))
  } else {
    align(center + horizon, grid(
      columns: if art-names.len() > 2 { 2 } else { art-names.len() },
      gutter: 2pt,
      ..art-names.map(name => image(
        width: 100%,
        height: if art-names.len() > 2 { (art-height - 2pt) / 2 } else { art-height },
        fit: "contain",
        art-path(name),
      ))
    ))
  }
]

#let theme-body(info) = (info.body-text.trim(), info.body-text-2.trim()).filter(value => value != "").join(" OR ")

#let resolve-theme-layout(info, art-names, is-alliance) = {
  let layouts = ()
  for art-height in art-height-candidates(art-names) {
    let body-top = theme-art-top + art-height + theme-copy-gap
    if is-alliance {
      body-top = body-top + theme-subtitle-height + theme-subtitle-gap
    }
    let body-height = theme-text-bottom - body-top
    if body-height > 0pt {
      for body-size in (10pt, 9pt, 8pt, 7pt) {
        layouts.push((
          art-height: art-height,
          body-top: body-top,
          body-height: body-height,
          body-size: body-size,
          flavor-size: if body-size > 8pt { 6.5pt } else { 6pt },
          flavor-source: "none",
          flavor-text: "",
        ))
      }
    }
  }
  let fitting = layouts.filter(layout => measure(
    width: theme-copy-width,
    theme-copy(theme-body(info), body-size: layout.body-size),
  ).height <= layout.body-height)

  // Prefer this copy's own flavor text, shrinking art and body as needed,
  // before falling back to another flavor text or none at all.
  for candidate in flavor-candidates(info) {
    for layout in fitting {
      let with-flavor = theme-copy(
        theme-body(info),
        flavor: candidate.text,
        body-size: layout.body-size,
        flavor-size: layout.flavor-size,
      )
      if measure(width: theme-copy-width, with-flavor).height <= layout.body-height {
        return (..layout, flavor-source: candidate.source, flavor-text: candidate.text)
      }
    }
  }
  if fitting.len() > 0 {
    return fitting.first()
  }

  let art-height = art-height-candidates(art-names).last()
  let body-top = theme-art-top + art-height + theme-copy-gap
  if is-alliance {
    body-top = body-top + theme-subtitle-height + theme-subtitle-gap
  }
  return (
    art-height: art-height,
    body-top: body-top,
    body-height: theme-text-bottom - body-top,
    body-size: 7pt,
    flavor-size: 5.3pt,
    flavor-source: "none",
    flavor-text: "",
  )
}

#let theme = (info: row-args) => {
  let bg = image(art-path("theme"))
  let phase-color = black
  let art-names = theme-art-values(info.art-name, info.name)
  let is-alliance = is-alliance-category(info.category) or is-alliance-theme(info.name)
  let title-text = info.name
  let title-fill = black
  from-die.step()
  context if calc.rem(from-die.get().at(0), 6) == 0 {
    from-die.update(0)
  }
  to-die.step()
  context if calc.rem(to-die.get().at(0), 6) == 0 {
    to-die.update(0)
  }
  context block(
    width: theme-card-width,
    height: theme-card-height,
    clip: true,
    {
      place(center + horizon, bg)
      studio-info(
        name: info.name,
        component: "Theme card",
        detail: (info.category, info.play-when).filter(value => value.trim() != "").join(" · "),
        art: if art-names == ("princess-token",) {
          (("daughter-of-kadashman-enlil-face", "daughter-of-mitanni-face").at(calc.rem(info.copy-index, 2)),)
        } else { art-names.map(art-file) },
        frame: "theme",
      )
      let layout = resolve-theme-layout(info, art-names, false)

      // text area
      place(center + top, dy: 0.32in, theme-title(title-text, fill: title-fill))
      let subtitle = (info.play-when.trim(), info.play-when-2.trim()).filter(value => value != "").join(" | ")
      if subtitle != "" {
        let subtitle-content = text(size: 7pt, weight: "bold", subtitle)
        let gift-category = if art-slug(info.name) == "famine-relief" {
          "Foodstuffs"
        } else if art-slug(info.name) == "military-aid" {
          "Military"
        } else if art-slug(info.name) == "knowledge-sharing" {
          "Knowledge and Ritual"
        } else if art-slug(info.name) == "international-style" {
          "Elite Industry"
        } else { none }
        if gift-category != none {
          let color-category = if gift-category == "Elite Industry" { "Luxury Industrial" } else { gift-category }
          subtitle-content = [#subtitle-content #text(size: 7pt, weight: "bold")[|] #box(
              fill: gift-category-color(color-category, colors.midnight),
              inset: (x: 4pt, y: 1.5pt),
              radius: 2pt,
              baseline: 1.5pt,
              text(fill: white, size: 7pt, weight: "bold", gift-category),
            )]
        }
        place(center + top, dy: 0.58in, subtitle-content)
      }
      place(center + top, dy: theme-art-top + 0.05in, render-theme-art(art-names, layout.art-height, copy-index: info.copy-index))
      place(center + top, dy: layout.body-top, block(
        width: theme-copy-width,
        height: layout.body-height,
      )[
        #let flavor = if layout.flavor-text != "" {
          theme-flavor(layout.flavor-text, body-size: layout.body-size, flavor-size: layout.flavor-size)
        } else { none }
        #let flavor-offset = if flavor == none { 0pt } else {
          measure(width: theme-copy-width, flavor).height + theme-text-gap
        }
        #place(bottom + left, dy: -flavor-offset, theme-copy(theme-body(info), body-size: layout.body-size))
        #if flavor != none {
          place(bottom + center, flavor)
        }
      ])
      place(bottom + center, dy: -14%, block(
        width: 80%,
        inset: (y: 4pt),
        outset: (y: 4pt),
        // die(text(spacing: 0.2pt)[$plus.minus $ 2]),
      ))
    },
  )
}

#let theme-back = () => block(
  width: theme-card-width,
  height: theme-card-height,
  clip: true,
)[
  #studio-info(name: "Theme back", component: "Theme card back", art: "lyre", frame: "theme")
  #place(center + horizon, image(art-path("theme")))
  #card-title("Themes", fill: colors.theme, top-offset: 0.40in)
  #place(center + horizon, dy: 0.1in, image(height: 1.45in, art-path("lyre")))
]

#let render-debug-theme(item) = {
  page()[
    #grid(
      columns: (2.6in, 1fr),
      gutter: 12pt,
      align: (center + top, left + top),
      theme(info: item),
      [
        #set text(size: 7pt)
        #text(size: 10pt, weight: "bold", item.name)
        #v(5pt)
        #context {
          let art-names = theme-art-values(item.art-name, item.name)
          let layout = resolve-theme-layout(item, art-names, false)
          table(
            columns: (0.75in, 1fr),
            stroke: rgb("#AAAAAA"),
            inset: (x: 3pt, y: 2pt),
            align: (left, left),
            ..metadata-row("name", item.name),
            ..metadata-row("category", item.category),
            ..metadata-row("count", item.count),
            ..metadata-row("cost", item.theme-cost),
            ..metadata-row("when", item.play-when),
            ..metadata-row("art", item.art-name),
            ..metadata-row("art h pt", layout.art-height / 1pt),
            ..metadata-row("body size pt", layout.body-size / 1pt),
            ..metadata-row("flavor used", layout.flavor-source),
            ..metadata-row("body", item.body-text),
            ..metadata-row("flavor", item.flavor-text),
            ..metadata-row("alt", item.alt-flavor),
          )
        }
      ],
    )
  ]
}

#let theme-mode = print-config.theme-mode

#let theme-cards-per-page = 9
#let theme-blank-card = block(width: theme-card-width, height: theme-card-height)

#let pad-theme-cards(cards) = {
  let remainder = calc.rem(cards.len(), theme-cards-per-page)
  if remainder == 0 {
    return cards
  }
  return (..cards, ..(theme-blank-card,) * (theme-cards-per-page - remainder))
}

#let mirrored-theme-grid(cards) = {
  let mirrored = ()
  for row in cards.chunks(3) {
    for column in range(3) {
      mirrored.push(row.at(2 - column, default: theme-blank-card))
    }
  }
  return mirrored
}

#let theme-grid-page(cards) = page(align(center + horizon, grid(
  rows: 3,
  columns: 3,
  gutter: 0pt,
  ..cards
)))

#let sheet = csv("../../data/themes.csv", row-type: dictionary)
#let themes = ()
#let repr-themes = ()
#for row in sheet {
  let row-name = row-value(row, ("NAME", "name"))
  if row-name == "OUTTAKES" or row-name == "GRAND TOTAL" {
    break
  }
  let theme-row = parse-theme-row(row)
  if theme-row.name != "" {
    themes.push(theme-row)
  }
  if theme-row.count > 0 {
    for i in range(theme-row.count) {
      repr-themes.push((..theme-row, copy-index: i))
    }
  }
}

#if theme-mode == "grid" or theme-mode == "preview" {
  let display-cards = (..repr-themes.map(it => theme(info: it)), theme-back())
  let columns = calc.max(1, calc.ceil(display-cards.len() / 5))
  set page(width: theme-card-width * columns, height: theme-card-height * 5, margin: 0pt)
  grid(
    columns: columns,
    gutter: 0pt,
    ..display-cards,
  )
} else if theme-mode == "debug" {
  set page(width: 8.5in, height: 4.5in, margin: (x: 0.25in, y: 0.5in))
  themes.map(render-debug-theme).join()
} else if theme-mode == "print" {
  set page(width: 8.5in, height: 11in, margin: 0em)
  let fronts = pad-theme-cards(repr-themes.map(it => theme(info: it)))
  let backs = pad-theme-cards(repr-themes.map(it => theme-back()))
  for indexes in range(fronts.len()).chunks(theme-cards-per-page) {
    theme-grid-page(indexes.map(index => fronts.at(index)))
    theme-grid-page(mirrored-theme-grid(indexes.map(index => backs.at(index))))
  }
} else if theme-mode == "cards" {
  set page(width: 2.5in, height: 3.5in, margin: 0in)
  repr-themes.map(it => page(align(center + horizon, theme(info: it)))).join()
} else if theme-mode == "card-back" {
  set page(width: theme-card-width, height: theme-card-height, margin: 0in)
  page(align(center + horizon, theme-back()))
} else {
  set page(width: 11in, height: 8.5in, margin: 0em)
  let sheet-card(card) = rotate(90deg, reflow: true, card)
  let fronts = pad-theme-cards(repr-themes.map(it => theme(info: it)))
  let backs = pad-theme-cards(repr-themes.map(it => theme-back()))
  for indexes in range(fronts.len()).chunks(theme-cards-per-page) {
    theme-grid-page(indexes.map(index => sheet-card(fronts.at(index))))
    theme-grid-page(mirrored-theme-grid(indexes.map(index => sheet-card(backs.at(index)))))
  }
}
