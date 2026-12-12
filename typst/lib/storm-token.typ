#import "round-token.typ": round-token
#import "colors.typ": colors
#import "helens.typ": ring-navy
#import "@preview/cetz:0.4.2"

// The same 1.25-inch, five-point ring as the gift tokens, in the Helen token navy.
#let storm-token(direction: true) = round-token(
  ring-navy,
  fill-color: white,
  overlay: block(width: 1in, height: 1in)[
    #image("../assets/art-low-res/storm.png", width: 1in, height: 1in, fit: "contain")
    // The arrow points right in the source art; the web game rotates the token.
    #if direction { place(center + horizon, cetz.canvas({
      import cetz.draw: *
      // A full arrow across the token.
      line(
        (-0.38in, -0.06in), (0.1in, -0.06in), (0.1in, -0.18in), (0.4in, 0in),
        (0.1in, 0.18in), (0.1in, 0.06in), (-0.38in, 0.06in),
        close: true, fill: colors.winter, stroke: none,
      )
    })) }
  ],
)
