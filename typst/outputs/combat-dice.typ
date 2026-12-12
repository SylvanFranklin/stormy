// Combat dice: 16 mm square faces, arranged as in the reference.
// Refresh data with: python3 scripts/export_google_sheets_csv.py
// Override the face size in millimeters: --input dice-size-mm=16
// One face per page, with <die-face> metadata for exports: --input layout=faces
#let size = float(sys.inputs.at("dice-size-mm", default: "16")) * 1mm
#let rows = csv("../../data/combat-dice.csv", row-type: dictionary)

// Reds sampled visually from the supplied reference; see README. Each blue
// matches its red's OKLCH lightness so the three tiers read alike on both.
#let palette = (
  "light red": rgb("ead3d3"), "light blue": oklch(88.6%, 0.03, 254deg),
  "red": rgb("c38384"), "blue": oklch(67.5%, 0.085, 254deg),
  "dark red": rgb("b01f18"), "dark blue": oklch(49%, 0.13, 258deg),
)
#let ink = rgb("102b39")
#let number-font = "Libertinus Serif"
#let artwork = (
  spear: "spear", sword: "sword", knife: "iron-knife", fist: "crushing-blow-die",
  shield: "shield-only", helmet: "helmet", breastplate: "thorax-common",
  "broken spear": "broken-spear", "broken sword": "broken-sword",
  "broken shield": "broken-shield", "broken helmet": "broken-helmet",
  octopus: "octopus",
)
#let sequences = (
  ((1, "light red"), (4, "light blue")),
  ((1, "light blue"), (4, "light red")),
  ((2, "red"), (5, "blue")),
  ((2, "blue"), (5, "red")),
  ((3, "dark red"), (6, "dark blue")),
  ((3, "dark blue"), (6, "dark red")),
)
#let art-image(name, width: size * 0.80) = image(
  "../../art/" + artwork.at(name) + ".png", width: width, height: size * 0.80, fit: "contain",
)
// A light disc with a bold upright numeral for octopus faces.
#let badge(value, color, radius) = circle(radius: radius, fill: color.lighten(72%), stroke: 0.6pt + ink,
  align(center + horizon, text(font: number-font, weight: "bold", number-type: "lining",
    size: radius * 1.45, fill: ink, top-edge: "cap-height", bottom-edge: "baseline", str(value))))
#let die-face(row) = {
  let kind = lower(row.at("image").trim())
  let color-name = lower(row.at("color").trim())
  let color = palette.at(color-name)
  let number-color = if color-name in ("dark red", "dark blue") { white } else { black }
  let value = int(float(row.at("damage")))
  let special = kind.starts-with("octopus ")
  block(width: size, height: size, fill: color, stroke: 0.45pt + ink, clip: true)[
    #if special {
      place(center + horizon, art-image("octopus"))
      place(center + horizon, badge(value, color, size * 0.18))
    } else if kind == "fist" {
      place(center + horizon, art-image(kind, width: size * 0.50))
    } else if kind == "knife" {
      place(center + horizon, rotate(73deg, art-image(kind, width: size * 0.58)))
    } else {
      place(center + horizon, art-image(kind))
    }
    #if not special and value != 0 {
      place(right + bottom, dx: -size * 0.08, dy: -size * 0.14,
        text(font: "Apple Chancery", size: size * 0.24, fill: number-color, str(value)))
    }
  ]
}
#let selected(die, color) = {
  let matches = rows.filter(row => row.at("Die number", default: "") != "" and int(float(row.at("Die number"))) == die and lower(row.at("color").trim()) == color)
  assert(matches.len() == 6, message: "Expected six faces for die " + str(die) + " / " + color)
  ("A", "B", "C", "D", "E", "F").map(face => {
    let found = matches.filter(row => upper(row.at("face").trim()) == face)
    assert(found.len() == 1, message: "Expected one face " + face + " for die " + str(die) + " / " + color)
    die-face(found.first())
  })
}
#if sys.inputs.at("layout", default: "sheet") == "faces" {
  set page(width: size, height: size, margin: 0pt)
  let first = true
  // Same order as the sheet: every die's first side, then the second.
  for (die, color) in (0, 1).map(side => sequences.map(pair => pair.at(side))).flatten().chunks(2) {
    for (face, content) in ("A", "B", "C", "D", "E", "F").zip(selected(die, color)) {
      if not first { pagebreak() }
      first = false
      let row = rows.find(row => row.at("Die number", default: "") != "" and int(float(row.at("Die number"))) == die and lower(row.at("color").trim()) == color and upper(row.at("face").trim()) == face)
      [#metadata((die: die, color: color, face: face, image: lower(row.at("image").trim()), damage: int(float(row.at("damage"))))) <die-face>]
      content
    }
  }
} else {
  set page(width: size * 6, height: size * 6, margin: 0pt)
  for side in (0, 1) {
    if side > 0 { pagebreak() }
    align(center + horizon, grid(columns: (size,) * 6, rows: (size,) * 6, gutter: 0pt,
      ..sequences.map(pair => selected(..pair.at(side))).flatten(),
    ))
  }
}
