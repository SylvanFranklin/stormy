// Delay card print sheet: 8 Delay cards, Delay II on every back.
// Letter pages, 3 × 3 cards; backs are mirrored for double-sided print.
//
// typst compile --root . typst/outputs/delay-sheet.typ output/delay-print.pdf
// Modes (--input delay-sheet-mode=…): print (default), cards, card-back.

#import "../lib/delay-card.typ": *

#let delay-count = int(sys.inputs.at("delay-count", default: "8"))
#let mode = sys.inputs.at("delay-sheet-mode", default: "print")
#let cards-per-page = 9
#let blank-card = block(width: delay-card-width, height: delay-card-height)

#let pad(items) = {
  let remainder = calc.rem(items.len(), cards-per-page)
  if remainder == 0 { return items }
  (..items, ..(blank-card,) * (cards-per-page - remainder))
}

// Reverse each row so each back lines up with its front.
#let mirrored(items) = {
  let result = ()
  for row in items.chunks(3) {
    for column in range(3) {
      result.push(row.at(2 - column, default: blank-card))
    }
  }
  result
}

#let grid-page(items) = page(align(center + horizon, grid(
  rows: 3,
  columns: 3,
  gutter: 0pt,
  ..items,
)))

#if mode == "cards" {
  set page(width: delay-card-width, height: delay-card-height, margin: 0in)
  delay-card()
} else if mode == "card-back" {
  set page(width: delay-card-width, height: delay-card-height, margin: 0in)
  delay-card-back()
} else {
  set page(width: 8.5in, height: 11in, margin: 0in)
  let fronts = pad(range(delay-count).map(_ => delay-card()))
  let backs = pad(range(delay-count).map(_ => delay-card-back()))
  for indexes in range(fronts.len()).chunks(cards-per-page) {
    grid-page(indexes.map(index => fronts.at(index)))
    grid-page(mirrored(indexes.map(index => backs.at(index))))
  }
}
