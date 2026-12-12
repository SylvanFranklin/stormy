#import "utils.typ": *
#import "round-sticker-utils.typ": round-sticker-pages, round-sticker-paired-pages
#import "round-token.typ": round-token-background

// Navy sampled from the Helen Year card frame (helen-year-navy).
#let ring-navy = rgb("#061e40")

#let helen-face-art(name) = art-slug(name) + "-face"
#let phantom-back-art = "helen-with-hands-over-eyes-grey-face"

#let parse-count(value) = {
  if value == "" {
    return 0
  }
  return int(float(value))
}

#let is-dashed(value) = art-slug(value).contains("dashed")

// Rings take the Helen Year card frame colors. The real Helen's ring is split
// into quadrants of the four heroes' colors, joined by navy sections;
// other solid rings are plain navy. Dashed rings borrow the
// damage-token radial marks, which close without a doubled dash.
#let helen-ring(dashed: false, heroes: false) = cetz.canvas({
  import cetz.draw: *
  if heroes {
    circle((0, 0), radius: 0.59in, fill: colors.fill, stroke: none)
    let hero-colors = (colors.odysseus, colors.menelaos, colors.talthybius, colors.paris)
    for (i, hero) in hero-colors.enumerate() {
      arc(
        (0, 0),
        start: 90deg + 90deg * i,
        delta: 90deg,
        radius: 0.59in,
        anchor: "origin",
        stroke: (thickness: 5pt, paint: hero.dark, cap: "butt"),
      )
    }
    // Plain navy sections join the hero colors where they meet.
    for i in range(4) {
      arc(
        (0, 0),
        start: 90deg * i - 10deg,
        delta: 20deg,
        radius: 0.59in,
        anchor: "origin",
        stroke: (thickness: 5pt, paint: ring-navy, cap: "butt"),
      )
    }
  } else {
    content((0, 0), round-token-background(ring-navy, dashed: dashed))
  }
})

#let token-label(value, fill: colors.midnight) = {
  if value == "" {
    return none
  }

  set text(white, size: 8pt, weight: "bold")
  let label-fill = if value.contains("Alliance") or value.contains("Fame") {
    colors.categories.luxury-finished
  } else {
    fill
  }
  box(fill: label-fill, inset: (x: 4pt, y: 2pt), radius: 3pt, value)
}

#let helen-token(
  art-name,
  dashed: false,
  heroes: false,
  label: "",
) = block(
  width: 1.25in,
  height: 1.25in,
  inset: 0em,
  fill: color.rgb(1, 1, 1, 0),
)[
  #place(center + horizon, helen-ring(dashed: dashed, heroes: heroes))
  #place(center + horizon, block(
    width: 1.08in,
    height: 1.08in,
    radius: 100em,
    clip: true,
  )[
    #image(art-path(art-name), width: 1.08in, height: 1.08in, fit: "cover", scaling: "smooth")
  ])
  #place(center + horizon, cetz.canvas({
    import cetz.draw: *

    circle(
      (0, 0),
      radius: 0.54in,
      stroke: (thickness: 3pt, paint: colors.cream),
      fill: colors.cream.transparentize(100%),
    )
  }))
  #if label != "" {
    place(center + bottom, dy: -0.24in, token-label(label, fill: ring-navy))
  }
]

#let helen-rows = csv("../../data/helens-princesses.csv", row-type: dictionary)

#let helen-pairs = {
  let pairs = ()
  for row in helen-rows {
    let count = parse-count(row.at("COUNT", default: "0"))
    let front = helen-token(
      helen-face-art(row.at("ART", default: "")),
      dashed: is-dashed(row.at("FRONT CIRCLE COLOR", default: "")),
    )
    let back = helen-token(
      helen-face-art(row.at("BACK", default: "")),
      dashed: is-dashed(row.at("BACK CIRCLE COLOR", default: "")),
      heroes: art-slug(row.at("BACK", default: "")) == "helen",
      label: row.at("BACK TEXT", default: ""),
    )

    pairs += ((front: front, back: back),) * count
  }
  pairs
}

#let helen-front-tokens = helen-pairs.map(pair => pair.front)
#let helen-back-tokens = helen-pairs.map(pair => pair.back)
#let helens = helen-front-tokens

#round-sticker-paired-pages(helen-front-tokens, helen-back-tokens)
