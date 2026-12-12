#import "../lib/utils.typ": colors, studio-info
#import "../lib/round-token.typ": round-token, token-border
#import "../lib/swept-tokens.typ": swept-token
#import "../lib/round-sticker-utils.typ": labeled-round-sticker, round-sticker-paired-pages

// The workbook describes physical tokens, not individual faces.
#let source = csv("../../data/damage-tokens.csv", row-type: dictionary)
#let pairs = source.map(row => {
  let front = lower(row.at("Front").trim())
  let back = lower(row.at("Back").trim())
  let quantity = int(row.at("Quantity").trim())
  assert(front in ("heavy", "medium", "light", "swept") and back in ("heavy", "medium", "light", "swept"), message: "Unknown damage token face")
  assert(quantity > 0, message: "Damage pair quantity must be positive")
  assert(not (front == "swept" and back == "swept"), message: "Swept cannot be on both sides")
  ((front: front, back: back),) * quantity
}).flatten()

// Keep the single-face interface used by the web asset exporters.
#let types = ("swept", "heavy", "medium", "light").map(name => (name, name, "1"))
#let token-for(row) = {
  let name = lower(row.at(0).trim())
  assert(name in ("heavy", "medium", "light", "swept"), message: "Unknown damage token: " + name)
  let border-color = if name == "swept" { white } else { colors.at(name) }
  let token = if name == "swept" {
    swept-token()
  } else {
    round-token(
      rgb(0, 0, 0, 0),
      art-name: if name == "heavy" { "man-overboard" } else { none },
      art-size: 1in,
      image-dy: 0%,
      overlay: if name in ("medium", "light") { image("../assets/" + name + "-damage.png", width: 1in) } else { none },
    )
  }
  block(width: 1.25in, height: 1.25in)[
    #place(center + horizon, token)
    #place(center + horizon, token-border(border-color))
  ]
}
#let face(name) = token-for((name,))
#let mode = sys.inputs.at("damage-mode", default: "preview")
#let selected = lower(sys.inputs.at("damage-name", default: ""))
#let display-types = if selected == "" { types } else {
  let matches = types.filter(row => lower(row.at(0).trim()) == selected)
  assert(matches.len() == 1, message: "Expected exactly one damage token named " + selected)
  matches
}

#if mode == "web" {
  set page(width: 1.25in, height: 1.25in, margin: 0pt, fill: rgb(0, 0, 0, 0))
  for row in display-types { page(align(center + horizon, token-for(row))) }
} else if mode == "pairs" {
  set page(width: 2.75in, height: 1.35in, margin: 0.05in, fill: white)
  for pair in pairs {
    page[
      #studio-info(name: pair.front + " / " + pair.back, component: "Damage token pair",
        detail: "Front: " + pair.front + " · Back: " + pair.back)
      #align(center + horizon, grid(columns: 2, gutter: 0.1in,
        labeled-round-sticker(face(pair.front), "F"),
        labeled-round-sticker(face(pair.back), "B")))
    ]
  }
} else if mode == "print" {
  round-sticker-paired-pages(pairs.map(pair => face(pair.front)), pairs.map(pair => face(pair.back)))
} else {
  set page(width: 1.875in, height: auto, margin: 0pt)
  set text(font: "Damascus")
  for row in display-types {
    page[
      #studio-info(name: row.at(0), component: "Damage token", detail: row.at(0))
      #block(width: 1.875in, height: 1.875in)[#align(center + horizon, token-for(row))]
      #v(5pt)
      #align(center, text(size: 12pt, weight: "bold", row.at(0)))
      #v(6pt)
    ]
  }
}
