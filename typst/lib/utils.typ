#import "@preview/cetz:0.4.2"
#import "colors.typ": colors

// List of components and cards needed for the game
// Theme, Voyage, Hospitality, 2.5 x 3.5 poker cards.
// Gifts, Pirates, Storms, Ships, Damage tokens 1.25 inch circular tokens
// Possibly down the line ally / enemy tokens.

#let poker-card = block.with(width: 2.5in, height: 3.5in)
#let art-slug(name) = {
  let slug = lower(name)
    .replace("&", "and")
    .replace(regex("[^a-z0-9]+"), "-")
    .trim("-", repeat: true)
  return slug.replace(regex("-+"), "-")
}

#let art-aliases = (
  "chiefherald": "merchant",
  "chief-herald": "merchant",
  "experthelmsman": "phrontis",
  "expert-helmsman": "phrontis",
  "fugitivediviner": "diviner",
  "fugitive-diviner": "diviner",
  "experthealer": "priest",
  "expert-healer": "priest",
  "masterarcher": "archer",
  "master-archer": "archer",
  "masternavigator": "masternavigator",
  "master-navigator": "masternavigator",
  "master-shipwork": "mastership",
  "famoussinger": "egyptian-singer",
  "famous-singer": "egyptian-singer",
  "singerbard": "egyptian-singer",
  "seapeoples": "seapeople",
  "rowers": "oars",
  "baboons": "baboon",
  "jewelry": "gold-jewelry",
  "axe": "doubleaxe",
  "common-bow": "bow",
  "uncommon-bow": "bow",
  "uncommon-spear": "fancy-spear",
  "rope": "rope-1",
  "wheat": "wheatbarley",
  "ivory-raw": "ivory",
  "uncommon-thorax": "thorax-uncommon",
  "common-thorax": "thorax-common",
  "canaanite-amphora-one": "canaanite-amphora-one",
  "amphora-one": "canaanite-amphora-one",
  "daughter-of-kashman-enlil": "daughter-of-kadashman-enlil",
  "fleet": "seapeople",
  "hermes2": "hermes-2",
  "shiftingwind": "shifting-wind",
  "contributions": "mazetokengreen",
  "crossesfull": "mazetokengreen",
  "ingot-bearer-detail": "copper-ingot",
  // Placeholder art: replace these aliases when their final assets arrive.
  "feint": "mazetokengreen",
  "epic-taunts": "mazetokengreen",
  "lineage": "mazetokengreen",
  "intercept": "pirate",
  "terracotta-fleet": "shipwreck",
  "will-of-zeus": "storm-god-strikes",
  "kuluhepa": "kelu-hepa",
  "kuluhepa-face": "kelu-hepa-face",
)

#let art-path = name => {
  let slug = art-slug(name)
  let asset = art-aliases.at(slug, default: slug)
  return "../../art-low-res/" + asset + ".png"
}

// The art file name (without extension) that art-path resolves to.
#let art-file(name) = {
  let slug = art-slug(name)
  return art-aliases.at(slug, default: slug)
}

// Invisible per-page details for the studio's hover cards, read with
// `typst query <entry> "<studio-info>"`: the item's name, the component it
// belongs to, its artwork, and the background or frame art behind it.
#let studio-info(name: "", component: "", detail: "", art: (), frame: none) = context [#metadata((
    page: here().page(),
    name: name,
    component: component,
    detail: detail,
    art: if type(art) == str { (art,) } else { art },
    frame: frame,
  )) <studio-info>]

#let parsed-flavor-text(value, size: 8pt) = {
  set text(size: size, style: "italic")
  // Non-greedy: one match per parenthetical or _italic_ span, so text between
  // two citations keeps its own style and can still wrap and justify.
  show regex("\([^()]*\)"): it => box(text(style: "normal", str(it.text)))
  show regex("_[^_]*_"): it => text(style: "italic", str(it.text).replace("_", ""))
  value
}

#let gift-background(ring-color, dashed: false) = {
  return cetz.canvas({
    import cetz.draw: *
    circle(
      (0, 0),
      radius: 0.59in,
      stroke: if dashed {
        (thickness: 5pt, paint: ring-color, dash: "dashed")
      } else {
        (thickness: 5pt, paint: ring-color)
      },
      fill: colors.fill,
    )
  })
}
#let die(n, invert: false) = {
  // if it is a number, then we return a number, else we return it as text
  let overall-scale = 0.9
  let size = (1 * overall-scale, 1 * overall-scale)
  let icons-color = colors.heavy
  let fill-color = white
  if invert {
    icons-color = white
    fill-color = colors.heavy
  }

  block()[
    #place(center + horizon, cetz.canvas({
      import cetz.draw: *
      rect((0, 0), size, fill: fill-color, radius: 4pt * overall-scale, name: "die", anchor: "center")
    }))
    #if type(n) == int {
      let dots-scale = 0.3 * overall-scale
      let faces = (
        (0, 0, 0, 0, 1, 0, 0, 0, 0),
        (1, 0, 0, 0, 0, 0, 0, 0, 1),
        (1, 0, 0, 0, 1, 0, 0, 0, 1),
        (1, 0, 1, 0, 0, 0, 1, 0, 1),
        (1, 0, 1, 0, 1, 0, 1, 0, 1),
        (1, 0, 1, 1, 0, 1, 1, 0, 1),
      )
      let face = faces.at(n - 1)
      let dots = face
        .enumerate()
        .map(((i, n)) => {
          let x = calc.rem((i), 3)
          let y = calc.floor((i) / 3.0)
          if n == 1 {
            return (x * dots-scale, y * dots-scale)
          }
        })
        .filter(n => n != none)
      place(center + horizon, cetz.canvas({
        import cetz.draw: *
        set-style(
          circle: (radius: 3pt * overall-scale, fill: icons-color, stroke: 0pt),
        )
        for point in dots {
          circle(point)
        }
      }))
    } else {
      place(center + horizon, text(icons-color)[= #n])
    }
  ]
}
