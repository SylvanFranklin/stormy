#import "../lib/utils.typ": *;
#import "tokens.typ": player-tokens;
#let marginx = 0.389in
#let marginy = 0.5in
#let gutter = 0.125in
#let rows = 9
#let collumns = 7

// add a debug info bar

#let master-array = (
  ..player-tokens,
)
#for chunk in master-array.chunks(rows * collumns) {
  set page(width: 8.5in, height: 11in, margin: (y: marginy, x: marginx))
  page(
    [
      #place(center + horizon, grid(
        rows: 9,
        columns: 7,
        gutter: gutter,
        ..chunk
      ))
    ],
  )
}

// All player tokens
// four colors
//
//
