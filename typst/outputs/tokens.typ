#import "../lib/colors.typ": colors
#import "../lib/round-token.typ": round-token-background
#import "../lib/helens.typ": token-label
#import "../lib/heroes.typ": heroes, hero-by-color, hero-colors, hero-symbol

// Square player markers, shared by print layouts and individual web exports.
#let width = 1in
#let height = 1in
// The heroes in the game (lib/heroes.typ). Print sheets and web exports use only these;
// the preview grid below shows every hero.
#let playable = heroes.filter(hero => hero.playable)
#let players = playable.map(hero => (hero.color, hero-colors(hero).light)).to-dict()

// Borderless black square with the player's name, in their color, above the art.
// Without a title the art is centred in the square.
#let player-token(img, title: none, text-fill: white, art-dy: 12%) = block(
  width: width,
  height: height,
  fill: black,
  inset: 4pt,
  {
    if title != none { place(center + top, dy: 3pt, text(size: 11pt, weight: "bold", fill: text-fill, title)) }
    place(center + horizon, dy: if title != none { art-dy } else { 0% }, img)
  },
)

#let marker-token(kind, color) = {
  let hero = hero-by-color(color)
  let art = if kind == "ally" {
    hero-symbol(hero, size: 0.675in)
  } else if kind == "sacked" {
    // Generic: no hero name, so the art uses the full square.
    return player-token(image("../assets/art-low-res/sackedcity.png", width: 100%, height: 100%, fit: "contain"))
  } else if kind == "new-foundation" {
    image("../assets/art-low-res/city.png", width: 100%, height: 76%, fit: "contain")
  } else {
    panic("Unknown player marker: " + kind)
  }
  player-token(
    art,
    text-fill: hero-colors(hero).light,
    title: hero.name,
  )
}

// The meander art sits high in its image, so offset it to centre the drawing in the square.
#let hidden-token = block(width: width, height: height, fill: black, clip: true,
  place(center + horizon, dx: -0.0017in, dy: 0.0417in, image("../../art-low-res/hidden.png", width: 0.85in)))

// Round fame marker, the size of a Helen token. The ring is the hero's dark color
// and the art is the hero's emblem (lib/heroes.typ), so it works for every hero color.
#let fame-value = 25
// The back of each fame token shows this lower value.
#let fame-back-value = 15
// Without the label (the emblem printed on a ship sheet) the art is centred.
#let fame-token(color, label: true, value: fame-value) = block(width: 1.25in, height: 1.25in, {
  let hero = hero-by-color(color)
  place(center + horizon, round-token-background(hero-colors(hero).dark))
  place(center + horizon, circle(radius: 0.54in, stroke: (thickness: 3pt, paint: colors.cream)))
  place(center + horizon, dy: if label { -0.09in } else { 0in }, hero-symbol(hero, size: 0.8in))
  if label { place(center + bottom, dy: -0.15in, token-label(str(value) + " Fame")) }
})
#let fame-token-back(color) = fame-token(color, value: fame-back-value)
// The gray emblem for "Random hero" on the web hero selection: the same token with a question mark.
#let random-emblem = block(width: 1.25in, height: 1.25in, {
  place(center + horizon, round-token-background(luma(120)))
  place(center + horizon, circle(radius: 0.54in, stroke: (thickness: 3pt, paint: colors.cream)))
  place(center + horizon, text(size: 46pt, weight: "bold", fill: luma(120))[?])
})
#let fame-tokens = players.keys().map(color => (fame-token(color),) * 3).flatten()
#let fame-token-backs = players.keys().map(color => (fame-token-back(color),) * 3).flatten()

#let player-tokens = ()
#for color in players.keys() {
  for i in range(5) { player-tokens.push(marker-token("ally", color)) }
  for i in range(5) { player-tokens.push(marker-token("sacked", color)) }
}

// Keep this order in sync with scripts/export_web_tokens.bash.
#import "../lib/storm-token.typ": storm-token
// Letters set one by one along the top of the ship circle, reading left to right.
#let arc-text(body, radius: 0.5in, fill: black, size: 10pt) = context {
  let letters = body.clusters().map(c => text(size: size, weight: "bold", fill: fill, tracking: 0pt, c))
  let widths = letters.map(l => measure(l).width + 0.6pt)
  let total = widths.sum()
  let angle = 0deg - total / radius * 1rad / 2
  for (letter, w) in letters.zip(widths) {
    let mid = angle + w / radius * 1rad / 2
    place(center + horizon, dx: radius * calc.sin(mid), dy: -radius * calc.cos(mid), rotate(mid, reflow: false, letter))
    angle += w / radius * 1rad
  }
}

#let ship-token(art, name, color) = place(center + horizon, circle(
  radius: 0.625in,
  fill: black,
  stroke: none,
)) + place(center + horizon, dy: 0.04in, image(
  art,
  width: 0.98in,
  height: 0.98in,
  fit: "contain",
)) + place(center + horizon, arc-text(name, radius: 0.5in, fill: color, size: 10pt))
#let hero-ship-token(hero) = ship-token("../assets/art/ship-" + hero.color + ".png", hero.name, hero-colors(hero).light)
// One hero per column, with the square markers between the ship and fame rows.
#let hero-token-rows(list, marker-kinds: ("ally", "sacked")) = (
  ..list.map(hero-ship-token),
  ..marker-kinds.map(kind => list.map(hero => align(center + horizon, marker-token(kind, hero.color)))).flatten(),
  ..list.map(hero => align(center + horizon, fame-token(hero.color))),
)
#let export-tokens = (
  ..hero-token-rows(playable),
  align(center + horizon, storm-token()),
  align(center + horizon, hidden-token),
)

#if sys.inputs.at("export", default: "false") != "true" {
  // Size the page to the grid so there is no extra whitespace at the sides.
  set page(width: auto, height: auto, margin: 0.35in)
  grid(
    columns: (1.25in,) * heroes.len(),
    gutter: 0.3in,
    ..(
      ..hero-token-rows(heroes, marker-kinds: ("ally", "sacked", "new-foundation")),
      ..heroes.map(hero => align(center + horizon, fame-token-back(hero.color))),
      align(center + horizon, storm-token()),
      align(center + horizon, hidden-token),
    ).map(token => block(width: 1.25in, height: 1.25in)[
      #token
    ]),
  )
} else {
  // One transparent page per web token, matching gift-web.typ.
  set page(width: 1.25in, height: 1.25in, margin: 0pt, fill: rgb(0, 0, 0, 0))
  for token in export-tokens { page(token) }
  page(align(center + horizon, storm-token(direction: false)))
  // The emblems without the fame label, for the web hero selection. They are last, so the page order above holds.
  for hero in playable { page(align(center + horizon, fame-token(hero.color, label: false))) }
  page(align(center + horizon, random-emblem))
}
