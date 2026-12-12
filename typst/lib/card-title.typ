// Matches the established title treatment on the front of Voyage cards.
#let card-title-font = "Libertinus Serif"
#let card-title-size = 30pt
#let card-title-top = 0.27in

#let card-title(
  title,
  fill: black,
  top-offset: card-title-top,
  size: card-title-size,
) = place(
  center + top,
  dy: top-offset,
  text(
    font: card-title-font,
    size: size,
    fill: fill,
    upper(title),
  ),
)
