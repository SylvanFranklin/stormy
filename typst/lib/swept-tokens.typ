#import "utils.typ": *

#let swept-token = () => {
  let image-size = 1.5in
  block(
    width: 1.25in,
    height: 1.25in,
    inset: 0em,
    radius: 100em,
    clip: true,
    {
      cetz.canvas({
        import cetz.draw: *
        content((0, 0), gift-background(colors.heavy, dashed: true))
        content((0, 0), block(
          width: image-size,
          height: image-size,
          clip: true,
          radius: 100em,
          place(center + horizon, dy: 3.6%, image(
            scaling: "pixelated",
            art-path("huge-wave"),
          )),
        ))
      })
    },
  )
}
