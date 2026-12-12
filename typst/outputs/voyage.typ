#import "../lib/utils.typ": *;
#import "../lib/print-config.typ": print-config
#import "../lib/card-title.typ": card-title
#import "delay.typ": delay-card

#let new-wind-value(n) = {
  if n == 0 {
    return 0
  }
  if n > 5 {
    return 1
  }
  return calc.floor(20 / (n + 1))
}

#let season-winds = (
  winter: (8, 6, 6, 5, 0, 3, 6, 2, 2).chunks(3).rev().flatten().map(new-wind-value),
  spring: (9, 5, 6, 4, 0, 3, 3, 2, 4).chunks(3).rev().flatten().map(new-wind-value),
  summer: (16, 4, 2, 5, 0, 2, 5, 2, 2).chunks(3).rev().flatten().map(new-wind-value),
  autumn: (11, 6, 6, 3, 0, 2, 3, 2, 3).chunks(3).rev().flatten().map(new-wind-value),
)

#let season-order = ("winter", "spring", "summer", "autumn")
#let cards-per-season = 16
#let voyage-art-path(name) = "../assets/art-low-res/" + name + ".png"
#let high-art-path(name) = "../assets/art/" + name + ".png"

#let voyage-card-width = 2.5in
#let voyage-card-height = 3.5in
#let cards-per-page = 9
#let voyage-mode = print-config.voyage-mode
#let storm-priorities = (
  default: (3, 7, 11, 15),
  autumn: (3, 7, 11, 13, 15),
  winter: (3, 5, 7, 11, 13, 15),
)

// Each season contains twelve cards based on its prevailing winds and four
// evenly-spaced special cards: two gentle all-direction winds and one strong
// wind along each cardinal axis. A small deterministic drift keeps repeated
// patterns from looking mechanically identical without making builds random.
#let voyage-special-kind(index) = {
  if calc.rem(index, 4) != 0 {
    return "normal"
  }
  return ("flat", "east-west", "flat", "north-south").at(calc.floor(index / 4))
}

#let voyage-drift(season, index, direction) = {
  if direction == 4 {
    return 0
  }
  let season-index = season-order.position(value => value == season)
  return calc.rem((index * 7) + (direction * 5) + (season-index * 2), 3)
}

#let voyage-winds(season, index) = {
  let prevailing = season-winds.at(season)
  let special = voyage-special-kind(index)
  let peak = calc.max(..prevailing)
  let base = prevailing

  if special == "flat" {
    base = (2, 2, 2, 2, 0, 2, 2, 2, 2)
  } else if special == "east-west" {
    base = (1, 1, 1, peak, 0, peak, 1, 1, 1)
  } else if special == "north-south" {
    base = (1, peak, 1, 1, 0, 1, 1, peak, 1)
  }

  return base.enumerate().map(pair => {
    let direction = pair.at(0)
    let value = pair.at(1)
    return value + voyage-drift(season, index, direction)
  })
}

#let has-storm(season, priority) = {
  return storm-priorities.at(season, default: storm-priorities.default).contains(priority)
}

#let priority-equation(season, priority) = {
  let tier = calc.floor((priority - 1) / 4)
  return (
    movement: 7 + (3 * tier),
    storm: has-storm(season, priority),
  )
}

#let wind-table(wind-values, season-color, storm: false) = {
  let gap = 2
  let creamy-circle-radius = 18pt
  let xy(i) = (calc.rem(i, 3), calc.floor(i / 3))

  cetz.canvas({
    import cetz.draw: *
    rect((0, 0), (2 * gap, 2 * gap), stroke: 2.2pt, on-layer: -3)
    group({
      scale(0.75, origin: (1 * gap, 1 * gap))
      rotate(45deg, origin: (1 * gap, 1 * gap))
      rect((0, 0), (2 * gap, 2 * gap), stroke: 2.2pt, on-layer: -3)
    })

    for i in range(0, 9) {
      let (x, y) = xy(i)
      let wind-value = wind-values.at(i)
      on-layer(-2, group({
        scale(0.82, origin: (1 * gap, 1 * gap))
        line(
          (1 * gap, 1 * gap),
          (x * gap, y * gap),
          stroke: (thickness: calc.max(int(wind-value), 1) * 1pt, paint: season-color),
          mark: (end: ">", fill: black),
        )
      }))

      if x != 1 or y != 1 {
        circle(
          (x * gap, y * gap),
          radius: creamy-circle-radius,
          fill: colors.cream,
          stroke: 2.2pt,
        )
        content((x * gap, y * gap), text(size: 18pt, str(wind-value)), on-layer: -1)
      } else {
        circle(
          (x * gap, y * gap),
          radius: creamy-circle-radius / 2,
          fill: season-color,
          stroke: 0pt,
        )
      }
    }

    if storm {
      circle(
        (1 * gap, 1 * gap),
        radius: creamy-circle-radius,
        fill: colors.cream,
        stroke: 2.2pt,
      )
      content(
        (1 * gap, 1 * gap),
        image(width: 0.42in, height: 0.42in, fit: "contain", voyage-art-path("storm")),
        on-layer: -1,
      )
    }
  })
}

#let voyage-card(info) = {
  let season = info.season
  let season-color = colors.at(season)
  let wind-values = voyage-winds(season, info.priority - 1)
  let rules = priority-equation(season, info.priority)

  block(
    width: voyage-card-width,
    height: voyage-card-height,
    clip: true,
  )[
    #studio-info(
      name: upper(info.season.first()) + info.season.slice(1) + " " + str(info.priority),
      component: "Voyage card",
      detail: if rules.storm { "Storm" } else { "" },
      art: if rules.storm { ("storm",) } else { () },
      frame: "voyage",
    )
    #place(center + horizon, image(width: 100%, height: 100%, fit: "cover", voyage-art-path("voyage")))
    #card-title(info.season, fill: season-color)
    #place(center + top, dy: 0.72in, text(size: 12pt, weight: "bold")[Priority #info.priority])
    #place(center + top, dy: 1.0in, wind-table(wind-values, season-color, storm: rules.storm))
  ]
}

#let voyage-back(info) = {
  let season-color = colors.at(info.season)
  block(
    width: voyage-card-width,
    height: voyage-card-height,
    clip: true,
  )[
    #studio-info(name: upper(info.season.first()) + info.season.slice(1) + " back", component: "Voyage card back", art: "dolphins", frame: "voyage")
    #place(center + horizon, image(width: 100%, height: 100%, fit: "cover", voyage-art-path("voyage")))
    #card-title(upper(info.season), fill: season-color)
    #place(center + horizon, dy: 0.18in, image(
      width: 2.05in,
      height: 2.05in,
      fit: "contain",
      high-art-path("dolphins"),
    ))
    #place(center + horizon, rect(
      width: voyage-card-width - 4pt,
      height: voyage-card-height - 4pt,
      stroke: (paint: season-color, thickness: 4pt),
    ))
  ]
}

#let voyage-cards = {
  let cards = ()
  for season in season-order {
    for index in range(cards-per-season) {
      cards.push((
        season: season,
        priority: index + 1,
      ))
    }
  }
  cards
}

#let blank-card = block(width: voyage-card-width, height: voyage-card-height)

#let pad-cards(cards) = {
  let remainder = calc.rem(cards.len(), cards-per-page)
  if remainder == 0 {
    return cards
  }
  return (..cards, ..(blank-card,) * (cards-per-page - remainder))
}

#let mirrored-grid-cards(cards) = {
  let mirrored = ()
  for row in cards.chunks(3) {
    for column in range(3) {
      mirrored.push(row.at(2 - column, default: blank-card))
    }
  }
  return mirrored
}

#let grid-page(cards) = page(align(center + horizon, grid(
  rows: 3,
  columns: 3,
  gutter: 0pt,
  ..cards
)))

#let fronts = pad-cards(voyage-cards.map(voyage-card))
#let backs = pad-cards(voyage-cards.map(voyage-back))

#if voyage-mode == "grid" or voyage-mode == "preview" {
  // The Delay card is shown alongside for comparison; it prints from delay.typ.
  let display-cards = (
    ..voyage-cards.map(voyage-card),
    ..season-order.map(season => voyage-back((season: season))),
    delay-card(),
  )
  let columns = calc.max(1, calc.ceil(display-cards.len() / 5))
  set page(width: voyage-card-width * columns, height: voyage-card-height * 5, margin: 0pt)
  grid(columns: columns, gutter: 0pt, ..display-cards)
} else if voyage-mode == "cards" {
  set page(width: voyage-card-width, height: voyage-card-height, margin: 0in)
  voyage-cards.map(info => page(align(center + horizon, voyage-card(info)))).join()
} else if voyage-mode == "backs" {
  set page(width: 8.5in, height: 11in, margin: 0in)
  for chunk in backs.chunks(cards-per-page) {
    grid-page(chunk)
  }
} else if voyage-mode == "card-backs" {
  set page(width: voyage-card-width, height: voyage-card-height, margin: 0in)
  season-order.map(season => page(align(center + horizon, voyage-back((season: season))))).join()
} else {
  set page(width: 8.5in, height: 11in, margin: 0in)
  for indexes in range(fronts.len()).chunks(cards-per-page) {
    grid-page(indexes.map(index => fronts.at(index)))
    grid-page(mirrored-grid-cards(indexes.map(index => backs.at(index))))
  }
}
