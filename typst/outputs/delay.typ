// Delay card: shuffled into the Voyage deck and styled like a plain Voyage
// card. The back is the Delay II card. Print sheet: typst/outputs/delay-sheet.typ.
//
// typst compile --root . typst/outputs/delay.typ output/delay.pdf
// Web: scripts/export_web_delay.bash

#import "../lib/delay-card.typ": *

// delay-mode=card renders the front only (web export); delay-mode=card-back
// renders the Delay II back; the default prints front and back.
#let delay-mode = sys.inputs.at("delay-mode", default: "print")

#set page(width: delay-card-width, height: delay-card-height, margin: 0in)
#if delay-mode == "card-back" {
  delay-card-back()
} else {
  delay-card()
  if delay-mode != "card" {
    pagebreak()
    delay-card-back()
  }
}
