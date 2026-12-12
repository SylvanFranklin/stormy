#import "../lib/gift-tokens.typ": *

#let gift-slug = sys.inputs.at("gift-slug", default: "")
#let copy-index = int(sys.inputs.at("copy-index", default: "0"))
#let side = sys.inputs.at("side", default: "front")

#let selected = gift-by-name.at(gift-slug, default: none)

#if selected == none {
  panic("Unknown gift slug: " + gift-slug)
}

#let selected-copy = gift-copy(selected, copy-index)
#let token = if side == "back" {
  render-gift-back-token(selected-copy)
} else {
  render-gift-token(selected-copy)
}

#set page(width: 1.25in, height: 1.25in, margin: 0pt)
#align(center + horizon, token)
