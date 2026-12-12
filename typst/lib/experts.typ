#import "utils.typ": *;

#let expert = (
  name: "Expert Helmsman",
  art-name: none,
) => {
  let image-name = if art-name == none { name } else { art-name }
  block(
    width: 1.25in,
    height: 1.25in,
    inset: 0em,
    clip: true,
    fill: color.rgb(1, 1, 1, 0),
    align(center + horizon, {
      cetz.canvas({
        import cetz.draw: *
        circle(
          (0, 0),
          radius: 0.59in,
          stroke: (thickness: 5pt, paint: colors.medium),
          fill: colors.fill,
        )
        let image-size = if art-slug(image-name) == "expert-helmsman" { 1.4in } else { 1in }
        content((0, 0), block(
          width: 1.1in,
          height: 1.1in,
          clip: true,
          radius: 100em,
          place(center + horizon, dy: if art-slug(image-name) == "expert-helmsman" { 0.2in } else { 0pt }, image(
            scaling: "pixelated",
            height: image-size,
            art-path(image-name),
          )),
        ))
        circle(
          (0, 0),
          radius: 0.59in,
          stroke: (thickness: 2pt, paint: white, dash: (5pt, 50pt)),
          fill: none,
        )
      })
    }),
  )
}

#let parse-count(value) = {
  if value == "" {
    return 1
  }
  return int(float(value))
}

#let parse-expert-row(row) = (
  name: row.at("NAME", default: row.at("Name", default: "")),
  count: parse-count(row.at("COUNT", default: row.at("Count", default: ""))),
  image: row.at("ART", default: row.at("Image", default: row.at("NAME", default: row.at("Name", default: "")))),
  card-text: row.at("BACK TEXT", default: row.at("Card Text", default: "")),
  flavor-text: row.at("Flavor Text", default: ""),
)

#let experts = (
  csv("../../data/experts.csv", row-type: dictionary)
    .filter(row => row.at("NAME", default: row.at("Name", default: "")) != "")
    .map(parse-expert-row)
)

#let render-expert-token(item) = expert(name: item.name, art-name: item.image)

#let expert-tokens = ()
#for item in experts {
  for i in range(item.count) {
    expert-tokens.push(render-expert-token(item))
  }
}

// Render a preview when this file is compiled directly. Imports only use the
// definitions above, so other documents can continue to place tokens themselves.
#set page(width: 8.5in, height: auto, margin: 0.5in)
#grid(
  columns: 5,
  gutter: 0.15in,
  ..experts.map(item => align(center)[
    #render-expert-token(item)
    #v(3pt)
    #text(size: 9pt, weight: "bold", item.name)
    #linebreak()
    #text(size: 7pt, "Art: " + item.image)
    #linebreak()
    #text(size: 7pt, art-path(item.image))
  ]),
)
