// template https://www.printplaygames.com/product/8-75-x-11-rule-booklet/
// pages must be a multiple of 4
#import "../lib/utils.typ": *;
#set text(16pt)
#set page(
  width: 8.5in,
  height: 11in,
  fill: colors.cream,
  // columns: 2,
  footer: context [
    #set text(colors.AUTUMN, 14pt)
    #set align(center)
    #smallcaps(counter(page).display("1 / 1", both: true))
  ],
)


#let any = die([?])
#let other = die([?], invert: true)
#let equal = place(center + horizon, text(28pt)[*\=*])
#let value = it => place(right + horizon, text(20pt)[*#it*])
#let name = it => place(right + horizon, text(20pt)[*#it*])
#let (one, two, three, four, five, six) = range(1, 7).map(it => die(it))


= Trial Combat (Player vs Player)
Starting with the aggressor players take turns rolling hands of five dice, with
the aim of creating on of the "poker hands" for points as shown in the
following table. Players will then alternate playing theme cards which have
the other mode of being able to influence the results
of dice.

#block(inset: 1em)[
  #grid(
    rows: 7,
    columns: 7,
    gutter: 2em,
    any, any, [], [], [], equal, value(1),
    any, any, any, [], [], equal, value(1),
    any, any, other, other, [], equal, value(2),
    any, any, any, any, [], equal, value(2),
    any, any, any, other, other, equal, value(3),
    one, two, three, four, five, equal, value(3),
    two, three, four, five, six, equal, value(3),
    other, other, other, other, other, equal, value(4),
  )
]

= Player vs Palace
The player must score equal to the rank of the palace in a single roll,
or the palace counterattacks with rank x damage. This process repeats until
either the palace is destroyed, the player reaches 0 crew or hit points, or
deciders to retreat.

= Player vs Pirates
Functions very similar to Player vs Palace except pirates deal two damage per turn and destroy one gift.
