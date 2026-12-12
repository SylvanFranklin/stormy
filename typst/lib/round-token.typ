#import "utils.typ": *

// Evenly spaced radial marks have no doubled dash where the circle closes.
// A (left, right) color pair splits the border vertically for hybrid tokens; the
// half-step offset keeps marks off the dividing line.
#let token-border(color) = cetz.canvas({
  import cetz.draw: *
  let split = type(color) == array
  for i in range(32) {
    let angle = 360deg * (i + if split { 0.5 } else { 0 }) / 32
    let direction = (calc.cos(angle), calc.sin(angle))
    let paint = if split { if direction.at(0) < 0 { color.at(0) } else { color.at(1) } } else { color }
    line(
      (direction.at(0) * 0.555in, direction.at(1) * 0.555in),
      (direction.at(0) * 0.625in, direction.at(1) * 0.625in),
      stroke: (paint: paint, thickness: 4pt),
    )
  }
})

#let round-token-background(ring-color, fill-color: colors.fill, dashed: false) = cetz.canvas({
  import cetz.draw: *
  circle(
    (0, 0),
    radius: 0.59in,
    stroke: if dashed { none } else { (thickness: 5pt, paint: ring-color) },
    fill: fill-color,
  )
  if dashed {
    content((0, 0), token-border(ring-color))
  }
})

#let round-token-value-bar(
  value,
  fill: colors.midnight,
  text-fill: white,
  inset: (x: 4pt, y: 1.5pt),
  radius: 2pt,
  size: 6pt,
  weight: "bold",
) = box(
  fill: fill,
  inset: inset,
  radius: radius,
  text(
    fill: text-fill,
    size: size,
    weight: weight,
    value,
  ),
)

#let round-token-art(
  art-name,
  size: 0.7in,
  image-dy: -10%,
  image-rotation: 0deg,
  value: none,
  value-dy: 18%,
) = block(
  width: size,
  height: size,
  radius: 100em,
  [
    #place(center + horizon, dy: image-dy, rotate(image-rotation, reflow: true, image(scaling: "pixelated", art-path(art-name))))
    #if value != none {
      place(center + bottom, dy: value-dy, value)
    }
  ],
)

#let round-token(
  ring-color,
  fill-color: colors.fill,
  dashed: false,
  sub-ring-color: none,
  art-name: none,
  art-size: 0.7in,
  image-dy: -10%,
  image-rotation: 0deg,
  value: none,
  value-dy: 18%,
  overlay: none,
) = block(
  width: 1.25in,
  height: 1.25in,
  inset: 0em,
  fill: color.rgb(1, 1, 1, 0),
  {
    cetz.canvas({
      import cetz.draw: *
      content((0, 0), round-token-background(ring-color, fill-color: fill-color, dashed: dashed))

      if sub-ring-color != none {
        circle(
          (0, 0),
          radius: 0.54in,
          stroke: (thickness: 3pt, paint: sub-ring-color),
          fill: colors.cream.transparentize(100%),
        )
      }

      if art-name != none {
        content((0, 0), round-token-art(
          art-name,
          size: art-size,
          image-dy: image-dy,
          image-rotation: image-rotation,
          value: value,
          value-dy: value-dy,
        ))
      }

      if overlay != none {
        content((0, 0), overlay)
      }
    })
  },
)
