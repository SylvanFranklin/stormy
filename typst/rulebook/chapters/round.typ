#import "../graphics.typ": game-figure

= Sequence of play <sequence>

Resolve Upkeep, Voyage, and Encounter in that order.

== Upkeep

- Draw and resolve a *Year* card.
- For *Trade*, explain how allied palaces produce, move, and trade gifts.

== Voyage

+ Explain how to deal Voyage cards and apply Delay cards. Show the Voyage
  card window before week 1 and between weeks.
+ In each of the four weeks, choose Voyage cards in secret, reveal them, and
  resolve them in priority order. Show how to read wind and movement values.
  Explain what changes when a ship reaches a palace.
+ Explain when to roll for storms, how to apply regional modifiers, and
  how damage or swept tokens affect a ship and the storm.

#pagebreak(weak: true)

=== Movement in deep and shallow water

#grid(
  columns: (1fr, 34mm),
  gutter: 8mm,
  align: top,
  [
    Both examples use the same Autumn Voyage card. Read the number in
    the direction you want to sail. It gives you the movement points
    for a straight route in that direction.

    In the web game, each highlighted movement circle shows a place
    where Menelaos can end the move. On the board, add the cost of each
    circle you enter and stop within the card's movement limit.
  ],
  align(center, image(
    "/web/public/cards/voyage/049-autumn-01.webp",
    width: 31mm,
    alt: "Autumn Voyage card, priority 1, with 4 movement points to the north.",
  )),
)

#v(5mm)
#grid(
  columns: (1fr, 1fr),
  gutter: 5mm,
  [
    *Deep water*
    #game-figure(
      "/typst/rulebook/assets/voyage-deep-water.webp",
      [Each dark circle you enter costs 2 points. With 4 points north, Menelaos can move two circles north.],
      alt: "Web game screenshot showing all movement circles for Menelaos in deep water. The destination two circles north has a white outline.",
    )
  ],
  [
    *Shallow water*
    #game-figure(
      "/typst/rulebook/assets/voyage-shallow-water.webp",
      [Each shallow circle costs 1 point. You can turn along a route that starts and stays in shallow water. Use the highest number on the card for this route. Menelaos can move four circles along the shallows.],
      alt: "Web game screenshot showing all movement circles for Menelaos in shallow water off Egypt, including a route four circles east along the shallows.",
    )
  ],
)

#pagebreak(weak: true)

=== Post-voyage

#grid(
  columns: (2fr, 1fr),
  gutter: 5mm,
  [
    #game-figure(
      "/typst/rulebook/assets/post-voyage-map.webp",
      [Voyage phase guide.],
      alt: "Map from the web game with a numbered green route to Paphos, a numbered red route that ends at sea, and three gold approach circles at Thebes.",
    ) <post-voyage-map>
  ],
  [
    Draw one Theme card for each different sea your ship traveled through.
    Odysseus draws one extra card. If your ship ends the voyage at sea, draw
    one extra card and skip Encounter. If you have more than seven Theme cards,
    discard cards until you have seven.

    Menelaos sails through three seas to Paphos.
    Odysseus sails through two seas and ends at sea. The dashed lines
    show the three circles that ships can use to enter or leave Thebes.
  ],
)

== Encounter

Explain how arrival order sets the order of encounters. For each approach,
give the requirements, the steps, and the possible results.

- For *Hospitality*, show how to draw, stage, and load gifts.
- For *Diplomacy*, explain gift spending, the alliance roll, and its modifiers.
- For *Sack*, explain the defense target, damage on failure, and taking Helen.

For hospitality and diplomacy, give the steps for oracle, repair, and Helen.
Include oracle purchases, Delay cards for extra repairs, and the four Helen
exchange cases.
