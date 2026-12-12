#import "../lib/web-palette.typ": web-palette as accents

#set document(title: "Stormy Seas rulebook outline")
#set page(
  paper: "us-letter",
  fill: accents.ui.paper,
  margin: (x: 0.9in, y: 0.75in),
  numbering: "1",
)
#set text(size: 11pt, fill: accents.ui.ink)
#set heading(numbering: "1.1")

#align(left)[
  #text(size: 26pt, weight: "bold")[Stormy Seas] \
  Rulebook outline
]

#outline(title: [Contents], depth: 1)

#include "chapters/overview.typ"
#include "chapters/components.typ"
#include "chapters/setup.typ"
#include "chapters/round.typ"
#include "chapters/game-end.typ"
#include "chapters/reference.typ"
