#let stickers-per-page = 6 * 8
#let sticker-pairs-per-page = stickers-per-page / 2
#let blank-round-sticker = block(
  width: 1.25in,
  height: 1.25in,
  inset: 0em,
)

#let pad-round-stickers(tokens) = {
  let remainder = calc.rem(tokens.len(), stickers-per-page)
  if remainder == 0 {
    return tokens
  }
  return (
    ..tokens,
    ..(blank-round-sticker,) * (stickers-per-page - remainder),
  )
}

#let round-sticker-grid-page(tokens) = page()[
  #place(center + horizon, grid(
    gutter: 0.0625in,
    rows: 8,
    columns: 6,
    ..tokens
  ))
]

#let round-sticker-pages(tokens) = {
  set page(width: 8.5in, height: 11in, margin: (y: 0.28in, x: 0.3438in))

  pad-round-stickers(tokens)
    .chunks(stickers-per-page)
    .map(round-sticker-grid-page)
    .join()
}

#let labeled-round-sticker(token, label) = block(
  width: 1.25in,
  height: 1.25in,
  inset: 0em,
)[
  #token
  #place(top + right, dx: -0.08in, dy: 0.04in, text(size: 7pt, weight: "bold", label))
]

#let round-sticker-paired-pages(fronts, backs, labels: true) = {
  set page(width: 8.5in, height: 11in, margin: (y: 0.28in, x: 0.3438in))

  let pair-count = calc.max(fronts.len(), backs.len())
  let pages = ()

  for page-indexes in range(pair-count).chunks(int(sticker-pairs-per-page)) {
    let tokens = ()
    for row-indexes in page-indexes.chunks(6) {
      for column in range(6) {
        if column < row-indexes.len() {
          let index = row-indexes.at(column)
          let front = fronts.at(index, default: blank-round-sticker)
          if labels {
            tokens.push(labeled-round-sticker(front, "F"))
          } else {
            tokens.push(front)
          }
        } else {
          tokens.push(blank-round-sticker)
        }
      }
      for column in range(6) {
        if column < row-indexes.len() {
          let index = row-indexes.at(column)
          let back = backs.at(index, default: blank-round-sticker)
          if labels {
            tokens.push(labeled-round-sticker(back, "B"))
          } else {
            tokens.push(back)
          }
        } else {
          tokens.push(blank-round-sticker)
        }
      }
    }
    pages.push(round-sticker-grid-page(pad-round-stickers(tokens)))
  }

  pages.join()
}
