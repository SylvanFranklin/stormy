#import "utils.typ": *;

#let damage-token = () => {
  let image-size = 1in
  block(
    width: 1.25in,
    height: 1.25in,
    inset: 0em,
    {
      cetz.canvas({
        import cetz.draw: *
        content((0, 0), gift-background(colors.heavy, dashed: true))
        content((0, 0), block(
          width: image-size,
          height: image-size,
          radius: 100em,
          align(center + horizon, image(
            scaling: "pixelated",
            art-path("man-overboard"),
          )),
        ))
      })
    },
  )
}

