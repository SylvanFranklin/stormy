// Delay card design, shared by typst/outputs/delay.typ (web export) and
// typst/outputs/delay-sheet.typ (print sheet). Styled like a plain Voyage card.

#import "utils.typ": *
#import "card-title.typ": card-title

// Same geometry and art sources as typst/outputs/voyage.typ.
#let delay-card-width = 2.5in
#let delay-card-height = 3.5in
#let delay-art-path(name) = "../assets/art-low-res/" + name + ".png"

// Matches the wind table's outlines and cream circles on Voyage cards.
#let delay-stroke = 2.2pt + black
#let delay-panel-width = 2.08in

// title: "Delay" for the front, "Delay II" for the back.
#let delay-card(
  title: "Delay",
  component: "Voyage deck card",
  rule: [Skip the next Voyage card.],
) = block(
  width: delay-card-width,
  height: delay-card-height,
  clip: true,
)[
  #place(center + horizon, image(width: 100%, height: 100%, fit: "cover", delay-art-path("voyage")))
  #studio-info(name: title, component: component, art: "ship-repair", frame: "voyage")
  #card-title(title, fill: colors.heavy)
  #place(center + top, dy: 0.82in, block(
    width: delay-panel-width,
    height: 1.4in,
    clip: true,
    stroke: delay-stroke,
    // PNG copy of the repair artwork; Typst 0.13 previews cannot read WebP.
    image(delay-art-path("ship-repair"), width: 100%, height: 100%, fit: "cover"),
  ))
  #place(center + top, dy: 2.4in, block(
    width: delay-panel-width,
    height: 0.78in,
    fill: colors.cream,
    stroke: delay-stroke,
    inset: (x: 8pt),
    align(center + horizon, text(size: 12pt, weight: "bold", rule)),
  ))
]

#let delay-card-back() = delay-card(
  title: "Delay II",
  component: "Delay card back",
  rule: [Skip the next two Voyage cards.],
)
