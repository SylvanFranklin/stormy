= Setup

+ Set out the board (@game-board) and prepare the shared supplies. Add a
  setup diagram to show starting locations for ships and storms.
+ Prepare the decks and discard piles. Specify how to prepare the Year and
  Voyage decks for each player count and season.
+ Prepare the Helen tokens (@helen-setup). Use 2 × the number of players + 5
  tokens: the Helen token and phantoms for the remainder. Shuffle them face
  down. Put one token face down on each palace for your player count. If Paris
  plays, add one more token and put it face down on his ship.
+ Select heroes and give each player a ship and ship sheet. List starting
  locations, gifts, cards, and special setup for each hero.

#let helen-row(palace, region, players) = (palace, region, players)
#figure(
  {
    set text(size: 9pt)
    table(
      columns: (auto, auto, auto),
      align: (left, left, center),
      inset: (x: 6pt, y: 3pt),
      stroke: none,
      table.header([*Palace*], [*Region*], [*Players*]),
      table.hline(),
      ..helen-row[Awarna][Lukka][2–4],
      ..helen-row[Ura][Hatti][2–4],
      ..helen-row[Nerabos][Syria][2–4],
      ..helen-row[Lapethos][Cyprus (north)][2–4],
      ..helen-row[Kourion][Cyprus (south)][2–4],
      ..helen-row[Sidon][Phoenicia][2–4],
      ..helen-row[Ashdod][Philistia][2–4],
      ..helen-row[Libya][Libya][2–4],
      ..helen-row[Thebes][Egypt][2–4],
      table.hline(),
      ..helen-row[House of Mopsos][Hatti][3–4],
      ..helen-row[Kanopos][Egypt][3–4],
      table.hline(),
      ..helen-row[Kition][Cyprus (north)][4],
      ..helen-row[Askalon][Philistia][4],
    )
  },
  caption: [Helen setup. Two players use 9 tokens, three use 11, and four use 13. Cyprus is one region, but its north (Enkomi, Lapethos, Kition) and south each get a Helen.],
) <helen-setup>
