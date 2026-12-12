// Sequence of Play card: a reference card, the size of a Theme or Voyage
// card, that lists the phases of a round. Nested bullets show which phases
// occur inside other phases.
//
// typst compile --root . typst/outputs/sequence-of-play.typ output/sequence-of-play.pdf

#import "../lib/utils.typ": *

// Damascus, as on Theme cards.
#set text(font: "Damascus")

#let sequence-card-width = 2.5in
#let sequence-card-height = 3.5in

// Phase colors, as in the phase bar of the web game (web/src/phase-colors.css).
#let bands(..cs) = {
  let cs = cs.pos()
  let n = cs.len()
  gradient.linear(..cs.enumerate().map(((i, c)) => ((c, i / n * 100%), (c, (i + 1) / n * 100%))).flatten().chunks(2))
}
#let phase-colors = (
  upkeep: colors.winter,
  trade: rgb("#FBDEAD"),
  // The bar uses the current season, darker by 20% of black for each week. The card shows autumn.
  voyage: bands(..range(4).map(week => color.mix((colors.autumn, 100% - week * 20%), (black, week * 20%), space: rgb))),
  pre-voyage: rgb("#1f8f8c"),
  inter-voyage: rgb("#40AAA8"),
  storm: gradient.linear(rgb("#467eaa"), rgb("#16466f"), angle: 20deg),
  post-voyage: rgb("#1f8f8c"),
  hosting: colors.spring,
  diplomacy: colors.winter,
  sack: colors.odysseus.dark,
  oracle: rgb("#53BAD0"),
  repair: colors.heavy,
  helen: colors.winter,
)

// A phase is (name, color, note, children). The note is optional detail in grey.
// Columns are alternatives that split the width; each has its own sequence.
#let phase(name, color, note: "", columns: (), ..children) = (
  name: name,
  color: color,
  note: note,
  columns: columns,
  children: children.pos(),
)

#let sequence = (
  phase("Upkeep", phase-colors.upkeep,
    phase("Year", phase-colors.upkeep, note: "Draw a Year card."),
    phase("Trade", phase-colors.trade, note: "Allied palaces may trade."),
  ),
  phase("Voyage", phase-colors.voyage,
    phase("Pre-voyage", phase-colors.pre-voyage, note: "You may play certain Theme cards."),
    phase("Weeks 1–4", phase-colors.voyage, note: "Lowest priority sails first.",
      phase("Storm", phase-colors.storm),
      phase("Inter-voyage", phase-colors.inter-voyage, note: "Play cards between weeks."),
    ),
    phase("Post-voyage", phase-colors.post-voyage, note: "Draw one Theme card per sea."),
  ),
  // The approach sets what follows: a sacked palace gives no oracle and no repair.
  phase("Encounter", phase-colors.hosting, columns: (
    phase("Hospitality", phase-colors.hosting,
      phase("Oracle", phase-colors.oracle),
      phase("Repair", phase-colors.repair),
      phase("Helen", phase-colors.helen),
    ),
    phase("Diplomacy", phase-colors.diplomacy,
      phase("Oracle", phase-colors.oracle),
      phase("Repair", phase-colors.repair),
      phase("Helen", phase-colors.helen),
    ),
    phase("Sack", phase-colors.sack,
      phase("Take Helen", phase-colors.sack),
    ),
  )),
)

#let sequence-ink = colors.heavy
#let sequence-indent = 0.14in

#let phase-marker(color, size) = box(
  width: size,
  height: size,
  fill: color,
)

#let phase-note(item, fill) = if item.note == "" { none } else {
  [#h(4pt)#text(size: 6pt, style: "italic", fill: fill, item.note)]
}

#let phase-line(item, depth, indent-limit: 1) = {
  let size = (10.5pt, 8pt, 7pt).at(depth)
  let marker = (0pt, 7pt, 6pt).at(depth)
  // The squares start at the left edge of the title bands.
  pad(left: sequence-indent * calc.min(depth - 1, indent-limit), grid(
    columns: (marker + 5pt, 1fr),
    align: horizon,
    phase-marker(item.color, marker),
    [#text(size: size, fill: sequence-ink, item.name)#phase-note(item, sequence-ink.lighten(35%))],
  ))
}

#let phase-tree(items, depth: 0) = for item in items {
  if depth == 0 {
    // A filled band, as in the phase bar.
    block(
      width: 100%,
      above: 8pt,
      below: 5.5pt,
      inset: (x: 5pt, y: 3pt),
      fill: item.color,
      text(size: 10pt, fill: rgb("#fff7e9"), tracking: 0.6pt, upper(item.name)),
    )
  } else {
    phase-line(item, depth)
  }
  phase-tree(item.children, depth: depth + 1)
  if item.columns.len() > 0 {
    grid(
      columns: (1fr,) * item.columns.len(),
      column-gutter: 3pt,
      row-gutter: 4.5pt,
      ..item.columns.map(column => block(
        width: 100%,
        inset: (x: 3pt, y: 2.5pt),
        fill: column.color,
        align(center, text(size: 6.5pt, fill: rgb("#fff7e9"), tracking: 0.3pt, upper(column.name))),
      )),
      ..item.columns.map(column => pad(left: 0pt, stack(
        spacing: 4pt,
        ..column.children.map(child => phase-line(child, 2, indent-limit: 0)),
      ))),
    )
  }
}

#let sequence-border = 5pt

#let sequence-card() = block(
  width: sequence-card-width,
  height: sequence-card-height,
  clip: true,
)[
  // A plain border: gift heavy, as thick as the ring on gift tokens.
  #place(center + horizon, rect(
    width: sequence-card-width - sequence-border,
    height: sequence-card-height - sequence-border,
    fill: colors.fill,
    stroke: sequence-border + colors.heavy,
  ))
  #studio-info(name: "Sequence of Play", component: "Reference card")
  #place(center + top, dy: 0.27in, text(
    size: 14pt,
    fill: sequence-ink,
    upper("Sequence of Play"),
  ))
  #place(center + top, dy: 0.56in, block(width: 2.04in, height: 2.75in)[
    #set align(left)
    #set par(leading: 0.5em, spacing: 0.5em)
    #set block(spacing: 0.5em)
    #phase-tree(sequence)
  ])
]

#set page(width: sequence-card-width, height: sequence-card-height, margin: 0in)
#sequence-card()
