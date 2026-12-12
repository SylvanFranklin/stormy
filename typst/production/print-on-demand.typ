// Compile from the repository root with --root .
#set document(title: "Stormy Seas print-on-demand estimate")
#let mono = ("DejaVu Sans Mono", "Menlo", "Courier New")
#let band = rgb("#232323")
#let header = rgb("#414141")
#let stripes(_, row) = if calc.even(row) { black } else { band }

#set page(paper: "us-letter", fill: black, margin: (x: 0.65in, y: 0.62in),
  footer: context [
    #set text(size: 8pt)
    Stormy Seas / Physical production
    #h(1fr)
    #counter(page).display()
  ],
)
#set text(font: mono, size: 10pt, fill: white)
#set par(leading: 0.54em)
#show raw: set text(font: mono)

#let small(body) = text(size: 8.5pt, body)
#let ref(url, label) = underline(link(url, label))

#let tgc = "https://www.thegamecrafter.com"
#let product(name, label) = ref(tgc + "/make/products/" + name, label)
#let part(name, label) = ref(tgc + "/parts/" + name, label)
#let map-link = product.with("SixFoldBoard")
#let cards-link = product.with("PokerDeck")
#let rounds-link = product.with("MiniCircleTile")
#let squares-link = product.with("LargeSquareChit")
#let ship-board-link = product.with("CustomLargePunchout")
#let document-link = product.with("Document")
#let combat-rules-link = product.with("SmallBooklet")
#let base-box-link = product.with("LargeStoutBoxTopAndSide")
#let combat-box-link = product.with("PokerBoosterBox")
#let hero-box-link = product.with("MediumStoutBoxTopAndSide")
#let standard-dice-link = part.with("d6-16mm-white")
#let cube-link(color, label) = part("cube-8mm-" + color, label)
#let base-cube-links = [#cube-link("red", [red]), #cube-link("green", [green]), #cube-link("blue", [blue]), #cube-link("bright-yellow", [bright yellow])]
#let hero-cube-links = [#cube-link("purple", [purple]), #cube-link("white", [white]), #cube-link("brown", [brown])]
#let mixed-token-links = [#rounds-link[round tiles] and #squares-link[square chits]]

#let base-cards = (
  ("Theme", 52, "32 designs. Includes Hidden."),
  ("Voyage", 48, "12 each for winter, spring, summer, and autumn."),
  ("Hospitality", 36, "Includes seven Expert Hospitality cards."),
  ("Helen Year", 22, "Four season cards and 18 Helen or event cards."),
  ("Delay", 8, "Delay II on the back."),
  ("Sequence of Play", 4, "One per player."),
)
#let base-rounds = (
  ("Gift tokens", 84, "Includes 45 with a soldier back. Count each pair once."),
  ("Damage / Swept tokens", 32, "Double-sided. 16 tokens have a Swept face."),
  ("Helen and Phantom tokens", 14, "One Helen and 13 Phantoms. 2 × players + 5 on the board, plus one aboard Paris."),
  ("Expert tokens", 7, "One per expert."),
  ("Storm marker", 1, "One per game."),
  ("Ship tokens", 4, "One per hero."),
  ("Fame markers", 12, "Three per hero. 25 Fame front and 15 Fame back."),
)
#let base-squares = (
  ("Sacked Palace / Allied", 20, "Five per hero. Sacked Palace front, Allied back."),
)
#let combat-cards = 31
#let base-ships = 4
#let extra-heroes = 3
#let expansion-rounds = extra-heroes * (1 + 3)
#let expansion-squares = extra-heroes * 5
#let cubes-per-hero = 8
#let base-cubes = 4 * cubes-per-hero
#let hero-cubes = extra-heroes * cubes-per-hero
#let count(rows) = rows.map(row => row.at(1)).sum()
#let sheets(qty, capacity) = calc.ceil(qty / capacity)

#let order-columns = ("1 copy", "10 copies", "100 copies")
#let price(one, ten, hundred) = (one, ten, hundred)
#let scale(rate, quantity) = rate.map(cents => cents * quantity)
#let sum-prices(..rates) = range(order-columns.len()).map(tier => rates.pos().map(rate => rate.at(tier)).sum())
#let subtotal(rows) = sum-prices(..rows.map(row => row.last()))
#let usd(cents) = {
  let whole = calc.floor(cents / 100)
  let fraction = calc.rem(cents, 100)
  "$" + str(whole) + "." + if fraction < 10 { "0" + str(fraction) } else { str(fraction) }
}

// The catalog lists stock part prices in ten-thousandths of a dollar.
#let stock-cents(rate) = rate.map(amount => calc.round(amount / 100))
#let wood-cube = price(1602, 991, 793)
#let bright-yellow-cube = price(1536, 936, 749)
#let white-d6 = price(6077, 4720, 3776)
#let cube-price(standard, yellow: 0) = stock-cents(sum-prices(
  scale(wood-cube, standard),
  scale(bright-yellow-cube, yellow),
))

#let poker-sheet = price(299, 219, 169)
#let document-sheet = price(182, 162, 133)
// Use the higher full-sheet catalog rate for this mix of small punchouts.
#let token-sheet = price(1040, 720, 550)
// Allow an extra $0.90 for 100 inches of cutting on the second ship.
#let ship-board-sheet = price(810, 805, 635).map(rate => rate + 90)
#let ships-per-sheet = 2
#let ship-sheets = sheets(base-ships, ships-per-sheet)
#let base-ship-boards = scale(ship-board-sheet, ship-sheets)
#let handling = (ref("https://help.thegamecrafter.com/article/84-bulk-pricing", [Handling]), [One fee per separately packed product.], price(89, 89, 89))
#let cards-per-sheet = 18
#let base-card-count = count(base-cards)
#let shared-card-count = base-card-count + combat-cards
#let base-poker-sheets = sheets(base-card-count, cards-per-sheet)
#let combat-poker-sheets = sheets(combat-cards, cards-per-sheet)
#let shared-poker-sheets = sheets(shared-card-count, cards-per-sheet)

#let rounds-per-slug = 6
#let squares-per-slug = 8
#let slugs-per-sheet = 10
#let token-slugs(rounds, squares) = (
  sheets(rounds, rounds-per-slug) + sheets(squares, squares-per-slug)
)
#let base-round-count = count(base-rounds)
#let base-square-count = count(base-squares)
#let base-token-slugs = token-slugs(base-round-count, base-square-count)
#let hero-token-slugs = token-slugs(expansion-rounds, expansion-squares)
#let shared-round-count = base-round-count + expansion-rounds
#let shared-square-count = base-square-count + expansion-squares
#let shared-token-slugs = token-slugs(shared-round-count, shared-square-count)
#let base-token-sheets = sheets(base-token-slugs, slugs-per-sheet)
#let hero-token-sheets = sheets(hero-token-slugs, slugs-per-sheet)
#let shared-token-sheets = sheets(shared-token-slugs, slugs-per-sheet)

#let rate-list(rate) = rate.map(usd).join(" / ")
#let cost-multiple(quantity, rate) = box[#quantity × (#rate-list(rate))]
#let priced(label, basis, quantity, rate) = (
  label,
  [#basis #cost-multiple(quantity, rate)],
  scale(rate, quantity),
)

#let base = (
  (map-link[Map board], [One 27 × 18 in Six-Fold Game Board.], price(2030, 2010, 1630)),
  priced(cards-link[Poker cards], [#base-card-count cards on Poker Deck sheets.], base-poker-sheets, poker-sheet),
  priced([Small punchouts], [#base-token-slugs mixed slugs of #mixed-token-links.], base-token-sheets, token-sheet),
  ([Region-visited cubes], [Eight 8 mm wooden cubes per color. #base-cube-links.], cube-price(base-cubes - cubes-per-hero, yellow: cubes-per-hero)),
  (standard-dice-link[Standard D6], [Two white 16 mm D6s.], stock-cents(scale(white-d6, 2))),
  priced(ship-board-link[Ship boards], [#base-ships large slugs on Custom Large Punchout sheets.], ship-sheets, ship-board-sheet),
  (document-link[Base rules], [One duplex US Letter Document.], document-sheet),
  (base-box-link[Base box], [Large Stout Box, printed top and sides.], price(2400, 2100, 1800)),
  handling,
)
#let combat-contents = (
  priced(cards-link[Trial Combat deck], [#combat-cards cards on Poker Deck sheets.], combat-poker-sheets, poker-sheet),
  (combat-rules-link[Combat rules], [One four-page Small Booklet.], price(275, 244, 201)),
)
#let combat = (
  ..combat-contents,
  (combat-box-link[Combat box], [Poker Booster Box.], price(965, 755, 590)),
  handling,
)
#let hero-contents = (
  priced([Hero punchouts], [#hero-token-slugs mixed slugs of #mixed-token-links.], hero-token-sheets, token-sheet),
  ([Region-visited cubes], [Eight 8 mm wooden cubes per color. #hero-cube-links.], cube-price(hero-cubes)),
  (document-link[Hero rules], [One duplex US Letter Document.], document-sheet),
)
#let heroes = (
  ..hero-contents,
  (hero-box-link[Hero box], [Medium Stout Box, printed top and sides.], price(1300, 1130, 940)),
  handling,
)
#let shared-combat-contents = sum-prices(
  subtotal(combat-contents),
  scale(poker-sheet, shared-poker-sheets - base-poker-sheets - combat-poker-sheets),
)
#let shared-hero-contents = sum-prices(
  subtotal(hero-contents),
  scale(token-sheet, shared-token-sheets - base-token-sheets - hero-token-sheets),
)

#let table-heading(..labels) = table.header(
  ..labels.pos().map(label => table.cell(fill: header, text(weight: "bold", label))),
)
#let inventory(columns, rows) = {
  set text(size: 8.5pt)
  table(columns: columns, align: (left, center, left, left), inset: (x: 5pt, y: 3pt),
    fill: stripes, stroke: none,
    table-heading("Component", "Qty", "Finished size", "Specification"),
    ..rows,
  )
}
#let group(name, rows, dimensions, item-link) = (
  table.cell(colspan: 4, fill: header)[*#name*],
  ..rows.map(((label, qty, detail)) => (item-link(label), str(qty), dimensions, detail)).flatten(),
)
#let cost-table(rows) = {
  set text(size: 8.5pt)
  table(columns: (1.47in, 1fr, 0.68in, 0.84in, 0.92in), align: (left, left, right, right, right),
    inset: (x: 5pt, y: 3.5pt), fill: stripes, stroke: none,
    table-heading("Component", "Pricing basis", ..order-columns),
    ..rows.map(((label, basis, rate)) => (label, basis, ..rate.map(usd))).flatten(),
    table.cell(colspan: 2, fill: header)[*Total per product*],
    ..subtotal(rows).map(cents => table.cell(fill: header, [*#usd(cents)*])),
  )
}

#text(size: 9pt)[PRODUCTION ESTIMATE / THE GAME CRAFTER / 10 DECEMBER 2026]
#v(3pt)
#text(size: 28pt, weight: "bold")[Stormy Seas]
#v(2pt)
#text(size: 13pt)[Base game and optional expansions]
#v(6pt)

The base game contains the four original heroes on shaped chipboard ship boards and uses the standard two dice. The Trial Combat and Additional Heroes expansions each require the base game. The Additional Heroes expansion adds choices for up to four players.

#let product-totals = (
  ("Base game", subtotal(base)),
  ("Trial Combat expansion", subtotal(combat)),
  ("Additional Heroes expansion", subtotal(heroes)),
)
#let bundle-totals = (
  ("Base game + Trial Combat", sum-prices(subtotal(base), shared-combat-contents)),
  ("Base game + Additional Heroes", sum-prices(subtotal(base), shared-hero-contents)),
  ("Base game + both expansions", sum-prices(subtotal(base), shared-combat-contents, shared-hero-contents)),
)
#let summary-row((label, rate)) = (label, ..rate.map(usd))
#{
  set text(size: 9pt)
  table(columns: (1fr, 0.92in, 0.92in, 1in), align: (left, right, right, right),
    inset: (x: 6pt, y: 5pt), fill: stripes, stroke: none,
    table-heading("Configuration", ..order-columns),
    table.cell(colspan: 4, fill: header)[*Separate products / per product*],
    ..product-totals.map(summary-row).flatten(),
    ..summary-row(("All three products, separate boxes", sum-prices(..product-totals.map(row => row.last())))),
    table.cell(colspan: 4, fill: header)[*One shared box / per set*],
    ..bundle-totals.map(summary-row).flatten(),
  )
}

#small[USD per unit before shipping, taxes, duties, and artwork preparation. Each column gives the unit cost at that order size for the product or set in the row. A shared box uses the #base-box-link[Large Stout Box] and one handling fee. Confirm fit with a sample.]

== Rules work before release

- *Base game.* Keep the standard two-die rules. Define what happens at a Trial Combat trigger in base-only play. The Theme deck includes Hidden, which refers to Trial Combat. Keep its other effect available in the base game and explain when the combat effect applies.
- *Trial Combat.* The expansion supplies the Trial Combat deck and a separate rules booklet. The cost assumes four pages.
- *Additional Heroes.* This estimate treats Agapenor, Teukros, and Dmetor as options for the existing four seats. Confirm the New Foundation setup for Agapenor. A higher player limit would need a separate rules and supply check.

#small[
  Component counts come from the print data in `data/` and the designs in `typst/outputs/`. This estimate uses the current 48 Voyage cards and eight region-visited markers per hero, one for each region. The 1,829-pixel board image supplies about 68 pixels per inch at print size. Use a higher-resolution source for the production board.
]

#pagebreak()

= Master component list

== Base game

#inventory((1.5in, 0.34in, 1.35in, 1fr), (
  table.cell(colspan: 4, fill: header)[*Board and ship boards*],
  map-link[Folding map board], "1", "27 × 18 in open", "Mounted chipboard. Folds to about 9 × 9 in.",
  ship-board-link[Ship boards], "4", "≈ 10 × 7.65 in", "2 mm chipboard, double-sided. Odysseus / Agapenor, Talthybius / Teukros, Paris / Dmetor, Menelaos on both faces. See page 4.",
  ..group([Poker cards / #count(base-cards) total], base-cards, "2.5 × 3.5 in", cards-link),
  ..group([Round punchouts / #count(base-rounds) total], base-rounds, "Ø 1.25 in", rounds-link),
  ..group([Square punchouts / #count(base-squares) total], base-squares, "1 × 1 in", squares-link),
  table.cell(colspan: 4, fill: header)[*Cubes, dice, rules, and packaging*],
  "Region-visited cubes", str(base-cubes), "8 mm cube", [Eight wood cubes per color. #base-cube-links.],
  standard-dice-link[Standard D6], "2", "16 mm cube", "Stock six-sided dice.",
  document-link[Base rules], "1", "8.5 × 11 in", "Price uses one duplex sheet. Final page count is open.",
  base-box-link[Printed rigid box], "1", "11 × 11 × 3.23 in", "Large Stout Box. Printed top and sides.",
))

== Trial Combat expansion

#inventory((1.5in, 0.34in, 1.35in, 1fr), (
  cards-link[Trial Combat cards], str(combat-cards), "2.5 × 3.5 in", "One deck with its own back.",
  combat-rules-link[Combat rules], "1", "2.5 × 3.5 in", "Four-page Small Booklet.",
  combat-box-link[Printed box], "1", "5.21 × 5.78 × 2.37 in", "Poker Booster Box. Separate product only.",
))

== Additional Heroes expansion

#inventory((1.5in, 0.34in, 1.35in, 1fr), (
  rounds-link[Ship tokens], str(extra-heroes), "Ø 1.25 in", "One per hero.",
  rounds-link[Fame markers], str(extra-heroes * 3), "Ø 1.25 in", "Three per hero.",
  squares-link[Sacked Palace / Allied], str(extra-heroes * 5), "1 × 1 in", "Five per hero. Sacked Palace front, Allied back.",
  "Region-visited cubes", str(hero-cubes), "8 mm cube", [Eight wood cubes per color. #hero-cube-links.],
  document-link[Hero rules], "1", "8.5 × 11 in", "One duplex US Letter sheet.",
  hero-box-link[Printed rigid box], "1", "6.13 × 9 × 2.25 in", "Medium Stout Box. Separate product only.",
))

#pagebreak()

= The Game Crafter cost detail

#small[Each multiplier uses the rates for orders of 1, 10, and 100 copies. Printed components use the vendor's bulk examples. Stock parts use the rate for the total quantity of each part in the order. See page #context counter(page).at(<sheet-breaks>).first() for sheet sizes and cuts that save a sheet.]

== Base game
#cost-table(base)

== Trial Combat expansion
#cost-table(combat)

== Additional Heroes expansion
#cost-table(heroes)

#v(6pt)
#small[
  In a shared box, pool the poker cards and the small punchouts by print type. The base game and Trial Combat use #cost-multiple(shared-poker-sheets, poker-sheet) for cards. The base game and Additional Heroes use #cost-multiple(shared-token-sheets, token-sheet) for small punchouts. Confirm the mixed-sheet price and box fit with the vendor. #ref("https://help.thegamecrafter.com/article/23-game-costs", [Quote guide]).
]

#pagebreak()

= Chipboard ship boards

Use a #ship-board-link[Custom Large Punchout] for each of the four base-game ships. The Game Crafter prints both faces of the 2 mm chipboard and cuts the outline from an SVG. Players press each ship out of its panel and discard the outer waste.

Print a base hero on the front of each board and an Additional Heroes ship on the back: Odysseus with Agapenor, Talthybius with Teukros, and Paris with Dmetor. Print Menelaos on both faces of the fourth board. The expansion uses these backs and adds only its tokens, cubes, and rules.

== Size and cut

- *Keep the cargo spaces at full scale.* The four print layouts use 11 × 8.5 in paper. The visible artwork and cargo circles span about 9.72 × 7.38 in. The panel measures 10.5 × 8.25 in and the cut must stay within 10.25 × 8 in. Center the art on the vendor template. Allow about 10 × 7.65 in for the finished outline, including a small border.
- *Cut around the ship and cargo circles.* Round the outline near the mast and oar. Leave enough material around each cargo circle to support a token. Inspect the paper outline with 1.25 in gift tokens before cutting a chipboard sample.
- *Test the white openings under the sail.* The outer cut removes the surrounding white area. Leave the under-sail openings as printed areas on the first proof to support the narrow mast. Test internal cutouts separately if those areas must come out. Add bleed and the small breaks that keep each piece attached to its panel. #ref("https://help.thegamecrafter.com/article/201-custom-punchouts-and-card-stock", [Custom punchout guide]).

== Effect on the estimate

#let paper-ships = scale(document-sheet, 4)
#let ship-upgrade = base-ship-boards.zip(paper-ships).map(((chipboard, paper)) => chipboard - paper)
#{
  set text(size: 8.5pt)
  table(columns: (1fr, 0.9in, 0.9in, 1in), align: (left, right, right, right),
    inset: (x: 5pt, y: 4pt), fill: stripes, stroke: none,
    table-heading("Four ship boards", ..order-columns),
    ..summary-row((document-link[Previous paper allowance], paper-ships)),
    ..summary-row((ship-board-link[Custom-cut chipboard allowance], base-ship-boards)),
    ..summary-row(("Increase in base game cost", ship-upgrade)),
  )
}

The estimate uses one ship per 10.5 × 8.25 in slug and two slugs per sheet. For each sheet, it adds #usd(90) for 100 inches of cutting on the second slug to the catalog example for one slug. The final SVG cut paths determine the exact cost. The slugs fit within the base box's 10.75 × 10.75 in interior footprint. Check the height of the complete pack.

A rectangular cut on the same custom panel is a simpler fallback. Four stock #product("LargeSquareBoard", [10 × 10 in Large Square Boards]) cost #rate-list(scale(price(1000, 805, 595), base-ships)) per set at the three order sizes. The base ship boards carry the three Additional Heroes ships on their backs, so the expansion has no ship sheets.


== Palace markers and region-visited cubes

The *Sacked Palace* markers are 1 in chipboard squares. Every front shows the same Sacked Palace art with no hero name. The back shows the Allied marker in the hero color, so one token serves both uses. The estimate allows five squares per hero at the double-sided #squares-link[Large Square Chit] price.

The *region-visited cubes* are plain 8 mm wood with the same color on every face. The size is about one-third of the width of a 1 in Sacked Palace marker. The estimate uses eight cubes per hero, one for each region.

- *Base game.* #base-cube-links.
- *Additional Heroes.* #cube-link("purple", [Purple]) for Agapenor, #cube-link("white", [white]) as the stock substitute for Teukros's olive, and #cube-link("brown", [brown]) for Dmetor's wine.

Use the vendor's 1–9 rate for eight cubes of each color, its 10–99 rate for 80, and its 100–999 rate for 800. These quantities correspond to orders of 1, 10, and 100 games.

#pagebreak()

= Print sizes and thresholds <sheet-breaks>

A slug is a section of a punchout sheet. Round and square tokens use the same size of slug. Each slug holds one token shape. The printer adds up the slugs and rounds up to whole sheets for each game copy. #ref("https://help.thegamecrafter.com/article/221-mix-n-match-punchouts", [Punchout guide]).

#{
  set text(size: 9pt)
  table(columns: (1fr, 1.3in, 1.65in, 1.42in), inset: (x: 5pt, y: 4pt), fill: stripes, stroke: none,
    table-heading("Component", "Finished size", "Print size", "Capacity"),
    cards-link[Poker cards], "2.5 × 3.5 in", "12 × 18 in sheet", [#cards-per-sheet cards / sheet],
    rounds-link[Round tokens], "Ø 1.25 in", "3.25 × 5.25 in slug", [#rounds-per-slug tokens / slug],
    squares-link[Square tokens], "1 × 1 in", "3.25 × 5.25 in slug", [#squares-per-slug tokens / slug],
    ship-board-link[Ship boards], "≈ 10 × 7.65 in", "10.5 × 8.25 in slug", [1 ship / slug],
  )
}

#small[Each small chipboard sheet holds #slugs-per-sheet slugs. Each large chipboard sheet holds #ships-per-sheet slugs. #ref("https://help.thegamecrafter.com/article/85-cards", [Card stock guide]).]

== Poker cards

#let card-cut-row(label, qty) = {
  let current = sheets(qty, cards-per-sheet)
  let target = calc.max(0, current - 1) * cards-per-sheet
  let cut = if current == 0 { [No sheets in use.] } else { [Keep #target. Cut #(qty - target).] }
  (label, [#qty cards / #current #if current == 1 [sheet] else [sheets]], cut)
}
#{
  set text(size: 9pt)
  table(columns: (1fr, 1.9in, 1.9in), inset: (x: 5pt, y: 4pt), fill: stripes, stroke: none,
    table-heading("Configuration", "Current", "To save one sheet"),
    ..card-cut-row("Base game", base-card-count),
    ..card-cut-row("Trial Combat, separate", combat-cards),
    ..card-cut-row("Base + Combat, shared", shared-card-count),
  )
}
Each sheet saved reduces the estimate by #rate-list(poker-sheet) per copy at the three order sizes.

== Small punchouts

#let token-cut-row(label, rounds, squares) = {
  let round-slugs = sheets(rounds, rounds-per-slug)
  let square-slugs = sheets(squares, squares-per-slug)
  let current = sheets(round-slugs + square-slugs, slugs-per-sheet)
  let target = (current - 1) * slugs-per-sheet
  let keep-rounds = (target - square-slugs) * rounds-per-slug
  let cut = if current == 0 {
    [No sheets in use.]
  } else if target == 0 {
    [Remove all #str(rounds + squares) tokens.]
  } else if keep-rounds < 0 {
    [Use at most #target slugs total.]
  } else {
    [Use at most #target slugs. Keep all squares and cut #calc.max(0, rounds - keep-rounds) rounds.]
  }
  let sheet-label = if current == 1 [sheet] else [sheets]
  (label, [#rounds rounds → #round-slugs slugs \ #squares squares → #square-slugs slugs \ #current #sheet-label total], cut)
}
#{
  set text(size: 9pt)
  table(columns: (1fr, 1.8in, 2.48in), inset: (x: 5pt, y: 4pt), fill: stripes, stroke: none,
    table-heading("Configuration", "Current", "To save one sheet"),
    ..token-cut-row("Base game", base-round-count, base-square-count),
    ..token-cut-row("Heroes, separate", expansion-rounds, expansion-squares),
    ..token-cut-row("Base + Heroes, shared", shared-round-count, shared-square-count),
  )
}
You can cut a mix of rounds and squares. Divide each remaining count by its capacity per slug, round each result up, and add them. The estimate falls by #rate-list(token-sheet) for each sheet saved. The vendor can also adjust the price for unused cutting.

== Ship boards

Two of the #base-ships ships must move off chipboard to save a print sheet. That saves about #rate-list(ship-board-sheet) in chipboard before the cost of any replacement ship sheets.
