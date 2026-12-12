// gifts.csv schema
// ----------------
// name: Display name for the gift/commodity. Section header rows may also use this field.
// Gift/Commod: Card category; "G" = unique gift, "C" = commodity/trade good.
// count: Number of physical copies to generate for this row.
// these categories are just for counting purposes, and shouldn't be displayed on the actual 
      // gold: Number of gold/wealth pips or scoring symbols shown in the source sheet.
      // gold sub: Subtotal/count contribution for the gold category.
      // red: Number of red/culture/ritual pips or scoring symbols shown in the source sheet.
      // red sub: Subtotal/count contribution for the red category.
      // black: Number of black/military/ship pips or scoring symbols shown in the source sheet.
      // black sub: Subtotal/count contribution for the black category.
// alliance categ: Set/monopoly category used for alliance and end-game scoring groupings.
// fame: Fame value printed on the token/card; "0" means no fame box is shown.
// fame*quant: Helper value for balancing/scoring math: fame multiplied by count/quantity.
// sub-ring: Inner-ring styling code; "n" = none/neutral, "w" = weapon, "a" = armor, "r" = rats/special.
// ability-text: Rules text for gifts with special abilities; non-empty values add an asterisk to fame.
// non-fungible: Marker for items that should be treated as unique/non-interchangeable.
// TYPE: Currently unused/legacy classification column.
// <blank column>: Unused spacer column from the spreadsheet export.
// backs: Comma-separated list of desired backs, one per physical copy. A single value repeats for all copies.
// cargo-type: Weight/color class used by gift(); "H" = heavy, "M" = medium, "L" = light.
//            Values like "TGH"/"TGM" are normalized below to their final character.




#import "utils.typ": *;
#import "round-token.typ": round-token, round-token-value-bar;
#import "soldier-tokens.typ": soldier-token, soldier-art-for;

#let web-gift-mode = sys.inputs.at("gift-mode", default: "") == "web"
#let gift-stack-count = if web-gift-mode {
  int(sys.inputs.at("gift-stack-count", default: "0"))
} else { 0 }
#assert(gift-stack-count >= 0, message: "gift-stack-count must be non-negative")

#let famebox(it, fill: colors.midnight, inset: 2pt) = {
  let values = it.split("|")
  let label = it
  // Zero leaves the bar neutral. Single-value gifts never need emphasis.
  if gift-stack-count > 0 and values.len() > 1 {
    let selected = calc.min(gift-stack-count, values.len()) - 1
    label = values.enumerate().map(((index, value)) => {
      if index == selected {
        // Outset preserves the printed bar's dimensions and number positions.
        box(
          fill: fill.lighten(35%),
          inset: 0pt,
          outset: (x: 0.5pt, y: 2pt),
          radius: 1.5pt,
          value,
        )
      } else { value }
    }).join([|])
  }
  round-token-value-bar(
    label,
    fill: fill,
    inset: inset,
    radius: 3pt,
    size: 12pt,
    weight: "regular",
  )
}

#let gift-category-color(alliance-category, fallback) = {
  if alliance-category == "Luxury Raw" {
    return colors.categories.luxury-raw
  }
  if alliance-category in ("Luxury Finished", "Luxury FInished", "Luxury Industial", "Luxury Industrial") {
    return colors.categories.luxury-finished
  }
  if alliance-category == "Wine and Oil" {
    return colors.categories.wine-and-oil
  }
  if alliance-category == "Foodstuffs" or alliance-category == "Foostuffs" {
    return colors.categories.foodstuffs
  }
  if alliance-category == "Knowledge and Ritual" {
    return colors.categories.knowledge-and-ritual
  }
  if alliance-category in ("Copper Industry", "Bronze Trade", "Military") {
    return colors.categories.copper-industry
  }
  return fallback
}

#let gift = (
  name: "ALMONDS",
  count: "1",
  gift-kind: "G",
  art-name: none,
  cargo-type: "H",
  alliance-category: "",
  fame: "0",
  sub-ring: "n",
  ability-text: "",
  non-fungible: "",
  legacy-type: "",
) => {
  let image-name = if art-name == none { name } else { art-name }
  let local-color = colors.heavy
  if cargo-type == "M" { local-color = colors.medium }
  if cargo-type == "L" { local-color = colors.light }
  let score-color = gift-category-color(alliance-category, local-color)
  let no-trade-border = name == "RATS"
  // Rats are a medium/heavy hybrid (not in the sheet): red dashes on the left, black on the right.
  let ring-color = if name == "RATS" { (colors.medium, colors.heavy) } else { local-color }

  if ability-text != "" {
    fame += "*"
  }

  // handle the sub ring cases for weapons and armor
  let sub-ring-color = colors.cream
  if sub-ring == "w" {
    sub-ring-color = colors.autumn
  }

  if sub-ring == "a" {
    sub-ring-color = colors.spring
  }

  round-token(
    ring-color,
    dashed: no-trade-border,
    sub-ring-color: sub-ring-color,
    art-name: image-name,
    image-dy: if name in ("COPPER INGOT", "TIN INGOT") { 0.02in } else if name == "GOAT" { -15% } else { -10% },
    image-rotation: if name == "TIN INGOT" { 90deg } else { 0deg },
    value: if name in ("ROPE", "GOAT") { famebox(if name == "ROPE" { "Repair" } else { "Oracle" }, fill: if name == "ROPE" { colors.heavy } else { rgb("#53BAD0") }, inset: (left: 4pt, right: 4pt, top: 3pt, bottom: 4pt)) } else if fame == "0" { none } else { famebox(fame, fill: score-color) },
    value-dy: if name == "ROPE" { 11% } else if name == "GOAT" { 16% } else if name == "GOLD" { 15% } else { 18% },
    overlay: if name in ("COPPER INGOT", "TIN INGOT") {
      block(width: 0.7in, height: 0.7in)[
        #place(center + top, dy: if name == "COPPER INGOT" { -0.05in } else { -0.08in }, grid(
          columns: (auto, auto), column-gutter: 0.03in, align: horizon,
          text(size: 16pt, weight: "bold")[×],
          if name == "COPPER INGOT" {
            rotate(90deg, reflow: true, image(art-path("tin-ingot"), width: 0.22in))
          } else {
            image(art-path("copper-ingot"), width: 0.22in)
          },
        ))
      ]
    } else if name == "CAT" {
      block(width: 0.7in, height: 0.7in)[
        #place(left + top, dx: 0.06in, dy: -0.08in, image(art-path("rats"), width: 0.22in))
        #place(left + top, dx: 0.06in, dy: 0.12in, line(length: 0.29in, angle: -45deg, stroke: 1.5pt + black))
      ]
    } else { none },
  )
}

#let parse-count(value) = {
  if value == "" {
    return 0
  }
  return int(float(value))
}

#let parse-fame(value) = {
  if value == "" {
    return "0"
  }
  if value.contains("|") {
    return value
  }
  if value.contains("/") or value.contains("*") {
    return value
  }

  let parsed = float(value)
  if parsed == 0 {
    return "0"
  }
  if calc.rem(parsed, 1) == 0 {
    return str(int(parsed))
  }
  return str(parsed)
}

#let parse-fame-columns(row) = {
  let values = ()
  for key in ("fame 1", "fame 2", "fame 3", "fame 4") {
    let value = parse-fame(row.at(key, default: ""))
    if value != "0" {
      values.push(value)
    }
  }
  if values.len() == 0 {
    return parse-fame(row.at("fame", default: ""))
  }
  return values.join("|")
}

#let parse-back-names(value) = {
  if value == "" {
    return ()
  }
  return value
    .split(",")
    .map(part => part.trim())
    .filter(part => part != "")
}

#let parse-cargo-type(value) = {
  if value.contains("TG") {
    return value.at(2)
  }
  return value
}

#let gift-cargo-overrides = (
  "cat": "L",
  "baboon": "M",
)

#let gift-cargo-type(row) = {
  let name = row.at("name", default: "")
  let cargo-type = parse-cargo-type(row.at("cargo-type", default: ""))
  return gift-cargo-overrides.at(art-slug(name), default: cargo-type)
}

#let art-map-key(kind, name) = art-slug(kind) + "/" + art-slug(name)

#let gift-art-overrides = (
  "gift/music-girls": "music-girls",
  "gift/vessel-blue": "vessel-blue",
  "gift/stand": "stand",
  "gift/tripod-one": "tripod-one",
  "gift/tripod-two": "tripod-two",
  "gift/common-thorax": "thorax-common",
  "gift/stone-scepter": "stone-scepter-handle",
  "gift/baboons": "baboon",
  "gift/jewelry": "gold-jewelry",
  "gift/axe": "doubleaxe",
  "gift/common-bow": "bow",
  "gift/uncommon-bow": "bow",
  "gift/uncommon-spear": "fancy-spear",
  "gift/rope": "rope-1",
  "gift/wheat": "wheatbarley",
  "gift/ivory-raw": "ivory",
  "gift/vessel-red": "vessel-red",
  "gift/lekythion": "lekythion",
  "gift/nepenthe": "nepenthe",
  "gift/vessel-blue-two": "vessel-blue-two",
  "gift/vessel-silver": "vessel-silver",
  "gift/simple-cloth": "simple-cloth",
  "gift/amphora-three": "amphora-three",
  "gift/canaanite-amphora-one": "canaanite-amphora-one",
  "gift/vessel-tall": "vessel-tall",
)

#let explicit-art-map = {
  let mapped = (:)
  for row in csv("../../data/art-map.csv", row-type: dictionary) {
    let kind = row.at("kind", default: "")
    let name = row.at("name", default: "")
    if kind != "" and name != "" {
      mapped.insert(art-map-key(kind, name), row.at("art", default: ""))
    }
  }
  mapped
}

#let gift-art-name(row) = {
  let key = art-map-key("gift", row.at("name", default: ""))
  let override = gift-art-overrides.at(key, default: none)
  if override != none {
    return override
  }

  let mapped = explicit-art-map.at(key, default: none)
  if mapped != none {
    if mapped == "" {
      return "theme"
    }
    return mapped
  }
  return row.at("name", default: "")
}

#let parse-gift-row(row) = (
  name: row.at("name", default: ""),
  gift-kind: row.at("Gift/Commod", default: ""),
  art-name: gift-art-name(row),
  back-names: parse-back-names(row.at("backs", default: "")),
  count: parse-count(row.at("count", default: "")),
  score-pips: (
    gold: parse-count(row.at("gold", default: "")),
    red: parse-count(row.at("red", default: "")),
    black: parse-count(row.at("black", default: "")),
  ),
  score-subtotals: (
    gold: parse-count(row.at("gold sub", default: "")),
    red: parse-count(row.at("red sub", default: "")),
    black: parse-count(row.at("black sub", default: "")),
  ),
  alliance-category: row.at("alliance categ", default: ""),
  fame: parse-fame-columns(row),
  fame-quantity: row.at("fame*quant", default: ""),
  sub-ring: row.at("sub-ring", default: "n"),
  ability-text: row.at("ability-text", default: ""),
  non-fungible: row.at("non-fungible", default: ""),
  legacy-type: row.at("TYPE", default: ""),
  cargo-type: gift-cargo-type(row),
)

#let gift-back-name(item, index) = {
  if item.back-names.len() == 0 {
    return item.name
  }
  if item.back-names.len() == 1 {
    return item.back-names.first()
  }
  return item.back-names.at(index, default: item.back-names.last())
}

#let gift-copy(item, index, back-index: 0) = {
  let copy = (
    name: item.name,
    gift-kind: item.gift-kind,
    art-name: item.art-name,
    back-names: item.back-names,
    count: item.count,
    score-pips: item.score-pips,
    score-subtotals: item.score-subtotals,
    alliance-category: item.alliance-category,
    fame: item.fame,
    fame-quantity: item.fame-quantity,
    sub-ring: item.sub-ring,
    ability-text: item.ability-text,
    non-fungible: item.non-fungible,
    legacy-type: item.legacy-type,
    cargo-type: item.cargo-type,
  )
  copy.insert("copy-index", index)
  copy.insert("back-index", back-index)
  copy.insert("back-name", gift-back-name(item, index))
  return copy
}

#let render-gift-token(item) = gift(
  name: item.name,
  count: str(item.count),
  gift-kind: item.gift-kind,
  art-name: item.art-name,
  cargo-type: item.cargo-type,
  alliance-category: item.alliance-category,
  fame: item.fame,
  sub-ring: item.sub-ring,
  ability-text: item.ability-text,
  non-fungible: item.non-fungible,
  legacy-type: item.legacy-type,
)

#let debug-value(value) = {
  if value == "" {
    return "—"
  }
  return str(value)
}

#let metadata-row(label, value) = (
  text(weight: "bold", label),
  text(debug-value(value)),
)

#let render-debug-gift(item) = {
  let pips = (
    "gold " + str(item.score-pips.gold)
      + " / red " + str(item.score-pips.red)
      + " / black " + str(item.score-pips.black)
  )
  let subtotals = (
    "gold " + str(item.score-subtotals.gold)
      + " / red " + str(item.score-subtotals.red)
      + " / black " + str(item.score-subtotals.black)
  )

  page()[
    #set text(size: 5.6pt)
    #align(center)[
      #text(size: 8pt, weight: "bold", item.name)
      #v(3pt)
      #scale(78%, render-gift-token(item))
    ]
    #v(2pt)
    #table(
      columns: (0.72in, 1fr),
      stroke: rgb("#AAAAAA"),
      inset: (x: 2pt, y: 1pt),
      align: (left, left),
      ..metadata-row("name", item.name),
      ..metadata-row("art", item.art-name),
      ..metadata-row("backs", item.back-names.join(", ")),
      ..metadata-row("this back", item.at("back-name", default: "")),
      ..metadata-row("kind", item.gift-kind),
      ..metadata-row("count", item.count),
      ..metadata-row("cargo", item.cargo-type),
      ..metadata-row("alliance", item.alliance-category),
      ..metadata-row("fame", item.fame),
      ..metadata-row("fame*count", item.fame-quantity),
      ..metadata-row("sub-ring", item.sub-ring),
      ..metadata-row("pips", pips),
      ..metadata-row("subtotals", subtotals),
      ..metadata-row("non-fungible", item.non-fungible),
      ..metadata-row("legacy type", item.legacy-type),
      ..metadata-row("ability", item.ability-text),
    )
  ]
}

#let gift-rows = csv("../../data/gifts.csv", row-type: dictionary)
#let gifts = (
  gift-rows
    .filter(row => row.at("Gift/Commod", default: "") in ("G", "U", "C", "O"))
    .map(parse-gift-row)
)

#let rep-gifts = ()
#let cheatsheet-gifts = ()
#let back-counts = (:)
#for g in gifts {
  for i in range(g.count) {
    let back-name = gift-back-name(g, i)
    let back-key = art-slug(back-name)
    let back-index = back-counts.at(back-key, default: 0)
    rep-gifts.push(gift-copy(g, i, back-index: back-index))
    back-counts.insert(back-key, back-index + 1)
  }
  if g.ability-text != "" {
    cheatsheet-gifts.push(g)
  }
}

#let gift-by-name = {
  let mapped = (:)
  for item in gifts {
    mapped.insert(art-slug(item.name), item)
  }
  mapped
}

#let gift-pairs = csv("../../data/gift-pairs.csv", row-type: dictionary)

#let blank-gift-back = block(
  width: 1.25in,
  height: 1.25in,
  inset: 0em,
)

#let render-gift-name-token(name, fallback) = {
  let item = gift-by-name.at(art-slug(name), default: none)
  if item != none {
    return render-gift-token(item)
  }
  return fallback
}

#let render-gift-pair-front(pair) = render-gift-name-token(
  pair.at("front-name", default: ""),
  blank-gift-back,
)

#let render-gift-pair-back(pair) = {
  let back-kind = pair.at("back-kind", default: "")
  let back-name = pair.at("back-name", default: "")

  if back-kind == "gift" or back-kind == "self" {
    return render-gift-name-token(back-name, blank-gift-back)
  }

  if back-kind == "soldier" {
    return soldier-token(variant: int(pair.at("back-variant", default: "0")))
  }

  if back-kind == "art" {
    let row = gift-rows.find(row => art-slug(row.at("name", default: "")) == art-slug(back-name))
    if row != none {
      return render-gift-token(parse-gift-row(row))
    }
    return gift(
      name: back-name,
      count: "1",
      gift-kind: "back",
      art-name: back-name,
      fame: "0",
    )
  }

  return blank-gift-back
}

// Name and art file for each side of a printed pair, for the studio's hover details.
#let gift-pair-side(name, kind: "gift", variant: "0") = {
  if kind == "soldier" {
    return (name: "Sea People", art: soldier-art-for(int(variant)))
  }
  if kind in ("gift", "self", "art") {
    let item = gift-by-name.at(art-slug(name), default: none)
    return (name: name, art: art-file(if item != none { item.art-name } else { name }))
  }
  return (name: "Blank", art: none)
}

#let gift-pair-front-tokens = gift-pairs.map(render-gift-pair-front)
#let gift-pair-back-tokens = gift-pairs.map(render-gift-pair-back)

#let render-gift-back-token(item) = {
  let back-name = item.at("back-name", default: item.name)
  if art-slug(back-name) in ("rowers", "sea-people", "sea-peoples") {
    return soldier-token(variant: item.at("back-index", default: 0))
  }

  let back-item = gift-by-name.at(art-slug(back-name), default: none)
  if back-item != none {
    return render-gift-token(back-item)
  }

  let row = gift-rows.find(row => art-slug(row.at("name", default: "")) == art-slug(back-name))
  if row != none {
    return render-gift-token(parse-gift-row(row))
  }

  return gift(
    name: back-name,
    count: "1",
    gift-kind: "back",
    art-name: back-name,
    cargo-type: item.cargo-type,
    alliance-category: item.alliance-category,
    fame: "0",
  )
}
