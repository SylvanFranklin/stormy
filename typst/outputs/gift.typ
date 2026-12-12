#import "../lib/gift-tokens.typ": *
#import "../lib/round-sticker-utils.typ": round-sticker-paired-pages, labeled-round-sticker
#import "../lib/swept-tokens.typ": swept-token
#import "../lib/print-config.typ": print-config

#let gift-mode = print-config.gift-mode

#if gift-mode == "debug" {
  set page(width: 3in, height: 3in, margin: 0.12in)
  gifts.map(render-debug-gift).join()
} else if gift-mode == "preview" {
  set page(margin: 6pt)
  align(center)[
    #(
      rep-gifts
        .chunks(6)
        .map(c => grid(
          columns: 6,
          gutter: 12pt,
          ..c.map(render-gift-token)
        ))
        .join()
    )
  ]
} else if gift-mode == "pairs" {
  // One printed pair per page, front and back side by side and labelled F and B
  // as on the print sheet.
  set page(width: 2.75in, height: 1.35in, margin: 0.05in, fill: white)
  for pair in gift-pairs {
    let front = gift-pair-side(pair.at("front-name", default: ""))
    let back = gift-pair-side(
      pair.at("back-name", default: ""),
      kind: pair.at("back-kind", default: ""),
      variant: pair.at("back-variant", default: "0"),
    )
    page[
      #studio-info(
        name: front.name + " / " + back.name,
        component: "Gift token pair",
        detail: "Front: " + front.name + " · Back: " + back.name,
        art: (
          "F: " + if front.art == none { "—" } else { front.art },
          "B: " + if back.art == none { "—" } else { back.art },
        ),
      )
      #align(center + horizon, grid(
        columns: 2,
        gutter: 0.1in,
        labeled-round-sticker(render-gift-pair-front(pair), "F"),
        labeled-round-sticker(render-gift-pair-back(pair), "B"),
      ))
    ]
  }
} else if gift-mode in ("compile", "web") {
  set page(width: 1.25in, height: 1.25in, margin: 0pt,
    fill: if gift-mode == "web" { rgb(0, 0, 0, 0) } else { white })
  let slug = sys.inputs.at("gift-slug", default: "")
  let selected = if gift-mode == "web" and slug != "" {
    (gift-by-name.at(slug),)
  } else { rep-gifts }
  selected.map(item => page(
    studio-info(
      name: item.name,
      component: "Gift token",
      detail: item.alliance-category,
      art: art-file(item.art-name),
    ) + if gift-mode == "web" {
      align(center + horizon, render-gift-token(item))
    } else { render-gift-token(item) }
  )).join()
} else {
  round-sticker-paired-pages(
    gift-pair-front-tokens,
    gift-pair-back-tokens,
  )
}
