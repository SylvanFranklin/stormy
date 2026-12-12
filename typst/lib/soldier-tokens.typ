#import "utils.typ": *

#let soldier-arts = ("sea-people1", "sea-people2", "sea-people3")
#let soldier-art-for(variant) = soldier-arts.at(calc.rem(variant, soldier-arts.len()))

#let soldier-token = (variant: 0) => {
  let image-size = 1in
  let art-name = soldier-art-for(variant)
  block(
    width: 1.25in,
    height: 1.25in,
    inset: 0em,
    {
      cetz.canvas({
        import cetz.draw: *
        content((0, 0), gift-background(colors.heavy))
        content((0, 0), block(
          width: image-size,
          height: image-size,
          radius: 100em,
          align(center + horizon, image(
            scaling: "pixelated",
            art-path(art-name),
          )),
        ))
        circle(
          (0.30in, 0),
          radius: 9pt,
          fill: colors.categories.copper-industry,
          stroke: none,
        )
        content((0.30in, 0), text(fill: white, size: 12pt)[2\*])
      })
    },
  )
}
