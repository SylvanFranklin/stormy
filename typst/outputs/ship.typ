#import "../lib/utils.typ": *;
#import "../lib/helens.typ": *;
#import "../lib/heroes.typ": heroes
#import "tokens.typ": fame-token

#let for-paper-print = true
#let for-web = sys.inputs.at("web", default: "false") == "true"
#let for-paper-print = not for-web
// style=mono: gray page, no ship art, a gray ship at the top left, monospace text (scripts/export_ship_thumbs.bash).
#let mono = sys.inputs.at("style", default: "") == "mono"
#let mono-bg = rgb("#3a3a3a")

#let height = 8in
#let width = 10.5in
#let gift-radius = 0.625in

#if for-paper-print {
  height = if for-web { 8in } else { 8.5in }
  width = if for-web { 10.5in } else { 11in }
}

#let heavy-medium-gift-slot(position) = {
  cetz.draw.circle(
    position,
    radius: 0.7in,
    stroke: (thickness: 5pt, paint: colors.heavy),
    fill: colors.fill,
  )
  cetz.draw.circle(
    position,
    radius: 0.65in,
    stroke: (thickness: 3pt, paint: colors.medium),
    fill: colors.fill,
  )
}

#let gift-slot(position, color) = cetz.draw.circle(
  position,
  radius: 0.7in,
  stroke: (thickness: 5pt, paint: color),
  fill: colors.fill,
)

#let heros = csv("../../data/heros.csv", row-type: dictionary)


// One sheet per hero in data/heros.csv; lib/heroes.typ gives each its ship color, in the same order.
#assert(heros.map(hero => hero.name) == heroes.map(hero => hero.name), message: "data/heros.csv and typst/lib/heroes.typ must list the same heroes in the same order")
#let player-colors = heroes.map(hero => hero.color)

// The cargo spaces along the hull, the same on every sheet.
#let cargo-slots = place(center + bottom, dy: -10%, cetz.canvas({
  import cetz.draw: *
  let gap-x = 3.8
  let gap-y = 2.0
  let nudge = 0.4
  gift-slot(((-gap-x * 3) - nudge, gap-y * 2.9), colors.light)
  gift-slot(((-gap-x * 3) + nudge, gap-y), colors.medium)
  heavy-medium-gift-slot((-gap-x * 2, 0))
  gift-slot((-gap-x, 0), colors.heavy)
  gift-slot((0, 0), colors.heavy)
  gift-slot((gap-x, 0), colors.heavy)
  heavy-medium-gift-slot((gap-x * 2, 0))
  gift-slot(((gap-x * 3) - nudge * 6, gap-y * 1.8), colors.medium)
  let shift = 0.7
}))

// ship-mode=double: double-sided print. Menelaos has his own sheet with his ship on both
// sides. Each other base hero (Odysseus, Talthybius, Paris) backs onto one expansion hero,
// in data/heros.csv order, so the four base heroes can all play at once.
#let ship-mode = sys.inputs.at("ship-mode", default: "single")

#let ship-sheet(color, hero) = {
  set page(height: height, width: width, margin: if for-web { 2pt } else { (bottom: 8pt, rest: 0pt) }, fill: if mono { mono-bg } else if for-web { none } else { white })
  set text(font: "DejaVu Sans Mono", fill: white) if mono
  page[
    // bottom most layer ship image
    #if mono {
      place(left + top, dx: 0.3in, dy: 0.3in, image(width: 2.4in, "../../output/ship-mono.png"))
    } else {
      place(center + horizon, dy: 0%, image(width: width, height: 7.4in, fit: "contain", "../assets/art/ship-" + color + ".png"))
    }
    // Vertical offsets are lengths, not percentages, so the print and web pages (different heights) agree.
    // The top of the name is level with the inside edge of the fame token's 5pt ring.
    #place(center + horizon, dy: -2.335in + 5pt, dx: 1.985in, block(width: 2.6in, align(left, text(32pt, weight: "bold", hero.name))))
    // The title sits just under the name and shrinks, if it must, to stay on one line.
    #place(center + horizon, dy: -1.03in + 5pt, dx: 1.985in, block(width: 2.6in, height: 2in, {
      set align(left + top)
      context {
        let natural = measure(text(18pt, weight: "bold", hero.title)).width
        text(calc.min(18pt, 18pt * (2.6in / natural)), weight: "bold", hero.title)
      }
      v(-1em)
      // Number columns in the heroes sheet become lines ahead of the custom ability; the sign marks each one.
      let bonuses = (("Diplomacy", "diplomacy"), ("Sack Palace", "sack-palace"), ("Diplomacy gifts", "diplomacy-gifts"), ("Hospitality gifts", "hospitality-gifts"), ("Sack gifts", "sack-gifts"))
        .map(((label, column)) => (label, hero.at(column, default: "")))
        .filter(((label, value)) => value != "" and int(value) != 0)
        .map(((label, value)) => (if int(value) > 0 { "+" } else { "−" }) + str(calc.abs(int(value))) + " " + label)
      let custom = hero.at("custom-ability", default: "")
      block(width: 100%, fill: colors.at(lower(hero.name)).light, inset: 6pt, {
        set text(14pt, weight: "bold")
        set text(fill: black) if mono
        if bonuses.len() > 0 { bonuses.join(linebreak()); if custom != "" { parbreak() } }
        if custom != "" { custom }
      })
    }))
    // The hero's emblem sits 0.27in below the top edge of the sail; the Helen space is just under it.
    // The Helen centre is the `helen` slot in web/src/ship-slots.ts.
    #place(center + horizon, dy: -1.866in, dx: -4%, fame-token(color, label: false))
    #place(center + horizon, dy: -0.535in, dx: -4%)[
      #helen-token(phantom-back-art)
    ]

    #cargo-slots
    // #place(center + bottom)[
    //   #grid(
    //     columns: 9,
    //     rows: 1,
    //     gutter: 1pt,
    //     ..range(1, 10).map(i => square(
    //       width: 1.1in,
    //       height: 1.1in,
    //       stroke: (thickness: 5pt, paint: colors.heavy),
    //       fill: colors.cream,
    //       place(center + horizon, text(28pt)[#i]),
    //     ))
    //   )
    // ]
  ]
}

#let sheets = player-colors.zip(heros)
#if ship-mode == "double" {
  let base-names = ("Odysseus", "Menelaos", "Talthybius", "Paris")
  let solo = sheets.filter(((color, hero)) => hero.name == "Menelaos")
  let base = sheets.filter(((color, hero)) => hero.name in base-names and hero.name != "Menelaos")
  let extra = sheets.filter(((color, hero)) => hero.name not in base-names)
  for sheet in solo { ship-sheet(..sheet); ship-sheet(..sheet) }
  for i in range(calc.max(base.len(), extra.len())) {
    // A hero without a partner gets a blank back.
    let front = base.at(i, default: none)
    let back = extra.at(i, default: none)
    if front != none { ship-sheet(..front) } else { ship-sheet(..back); back = none }
    if back != none { ship-sheet(..back) } else { page[] }
  }
} else {
  for sheet in sheets { ship-sheet(..sheet) }
}

// The web hero selection shows a gray ship with an empty sail for "Random hero"
// (scripts/export_ship_sheets.bash; the art is from scripts/recolor_ship.py gray 0 0).
#if for-web and not mono {
  set page(height: height, width: width, margin: 2pt, fill: none)
  page[
    #place(center + horizon, dy: 0%, image(width: width, height: 7.4in, fit: "contain", "../assets/art/ship-gray.png"))
    #cargo-slots
  ]
}
