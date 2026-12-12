#import "../lib/utils.typ": *;
#import "../lib/experts.typ": *;
#import "../lib/print-config.typ": print-config
#import "../lib/card-title.typ": card-title

#let title-color(kind) = {
  let kind = lower(kind)
  if kind == "theme" { return colors.spring }
  if kind == "gifts" { return colors.medium }
  if kind == "heal" { return colors.autumn }
  if kind == "helen" { return colors.spring }
  if kind == "ally" { return colors.autumn }
  if kind == "hostile" { return colors.medium }
  if kind == "expert" { return colors.winter }

  return black
}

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

#let hospitality-card-width = 2.5in
#let hospitality-card-height = 3.5in
#let hospitality-cards-per-page = 9
#let hospitality-blank-card = block(width: hospitality-card-width, height: hospitality-card-height)

#let abduction = image(art-path("abduction"))
#let loving = image(art-path("loving"))

#let expert-key(name) = lower(name.replace(" ", ""))

#let experts-by-key = {
  let mapped = (:)
  for item in experts {
    mapped.insert(expert-key(item.name), item)
  }
  mapped
}

#let hospitality = index-value => {
  let index = index-value.at(0)
  let args = index-value.at(1)
  let expert-info = experts-by-key.at(expert-key(args.name), default: none)
  let is-expert = expert-info != none
  let width-inches = hospitality-card-width
  let height-inches = hospitality-card-height
  let content-height = height-inches - 0.4in
  let expert-art-height = 1.25in
  let bg = image(art-path("hospitality"))
  block(
    width: width-inches,
    height: height-inches,
    clip: true,
    {
      place(center + horizon, bg)
      studio-info(
        name: args.name,
        component: if is-expert { "Hospitality card (expert)" } else { "Hospitality card" },
        detail: args.kind,
        art: if is-expert { (art-file(if expert-info.image == none or expert-info.image == "" { expert-info.name } else { expert-info.image }),) } else { () },
        frame: "hospitality",
      )

      // text area
      place(center + horizon, block(
        width: width-inches - 0.2in,
        height: content-height,
        inset: 1em,
      )[
        #set align(center + top)
        #text(18pt, fill: title-color(args.kind), args.name)
        \
        #if args.gifts != "0.0" and args.gifts != "0" [
          #block(width: 100%)[
            Gifts: #args.gifts
          ]
        ]
        #if is-expert {
          block(height: expert-art-height, align(center + bottom, expert(
            name: expert-info.name,
            art-name: expert-info.image,
          )))
          v(-3pt)
        }
        #block(
          width: 100%,
          height: if is-expert { content-height - expert-art-height - 0.82in } else { auto },
        )[
          #par(justify: true, text(12pt, args.body-text))
        ]

        #set align(bottom + center)
        #if not is-expert and lower(args.name.trim()) != "waylaid" and args.flavor-text.trim() != "" {
          block(width: 100%, fill: rgb("#E9CF9F"), inset: (x: 4pt, y: 3pt), breakable: false)[
            #par(justify: true, parsed-flavor-text(args.flavor-text, size: 8pt))
          ]
        }])
    },
  )
}

#let hospitality-back = () => block(
  width: hospitality-card-width,
  height: hospitality-card-height,
  clip: true,
)[
  #studio-info(name: "Hosting back", component: "Hospitality card back", art: "delay", frame: "hospitality")
  #place(center + horizon, image(art-path("hospitality")))
  #card-title("Hosting", fill: colors.hospitality, top-offset: 0.40in)
  #place(center + horizon, dy: 0.1in, image(height: 1.45in, art-path("delay")))
]

#let render-debug-hospitality(index-value) = {
  let args = index-value.at(1)
  page()[
    #grid(
      columns: (2.6in, 1fr),
      gutter: 12pt,
      align: (center + top, left + top),
      hospitality(index-value),
      [
        #set text(size: 7pt)
        #text(size: 10pt, weight: "bold", args.name)
        #v(5pt)
        #table(
          columns: (0.75in, 1fr),
          stroke: rgb("#AAAAAA"),
          inset: (x: 3pt, y: 2pt),
          align: (left, left),
          ..metadata-row("name", args.name),
          ..metadata-row("count", args.count),
          ..metadata-row("kind", args.kind),
          ..metadata-row("gifts", args.gifts),
          ..metadata-row("body", args.body-text),
          ..metadata-row("flavor", args.flavor-text),
          ..metadata-row("notes", args.at("NOTES", default: "")),
        )
      ],
    )
  ]
}



#let sheet = csv("../../data/hospitality.csv", row-type: dictionary)
#let rows = sheet.filter(it => it.body-text.len() > 0)
#let indexed-rows = rows.enumerate()
#let repr-indexed-rows = ()
#for index-value in indexed-rows {
  let args = index-value.at(1)
  for i in range(int(float(args.count))) {
    repr-indexed-rows.push(index-value)
  }
}
#let cards = repr-indexed-rows.map(hospitality)
#let hospitality-mode = print-config.hospitality-mode

#let pad-hospitality-cards(cards) = {
  let remainder = calc.rem(cards.len(), hospitality-cards-per-page)
  if remainder == 0 {
    return cards
  }
  return (..cards, ..(hospitality-blank-card,) * (hospitality-cards-per-page - remainder))
}

#let mirrored-hospitality-grid(cards) = {
  let mirrored = ()
  for row in cards.chunks(3) {
    for column in range(3) {
      mirrored.push(row.at(2 - column, default: hospitality-blank-card))
    }
  }
  return mirrored
}

#let hospitality-grid-page(cards) = page(align(center + horizon, grid(
  rows: 3,
  columns: 3,
  gutter: 0pt,
  ..cards
)))

#if hospitality-mode == "grid" or hospitality-mode == "preview" {
  let display-cards = (..cards, hospitality-back())
  let columns = calc.max(1, calc.ceil(display-cards.len() / 5))
  set page(width: hospitality-card-width * columns, height: hospitality-card-height * 5, margin: 0pt)
  grid(columns: columns, gutter: 0pt, ..display-cards)
} else if hospitality-mode == "debug" {
  set page(width: 8.5in, height: 4.5in, margin: (x: 0.25in, y: 0.5in))
  indexed-rows.map(render-debug-hospitality).join()
} else if hospitality-mode == "cards" {
  set page(width: hospitality-card-width, height: hospitality-card-height, margin: 0em)
  cards.map(it => page(align(center + horizon, it))).join()
} else if hospitality-mode == "card-back" {
  set page(width: hospitality-card-width, height: hospitality-card-height, margin: 0em)
  page(align(center + horizon, hospitality-back()))
} else {
  set page(width: 8.5in, height: 11in, margin: 0em)
  let fronts = pad-hospitality-cards(cards)
  let backs = pad-hospitality-cards(cards.map(it => hospitality-back()))
  for indexes in range(fronts.len()).chunks(hospitality-cards-per-page) {
    hospitality-grid-page(indexes.map(index => fronts.at(index)))
    hospitality-grid-page(mirrored-hospitality-grid(indexes.map(index => backs.at(index))))
  }
}
