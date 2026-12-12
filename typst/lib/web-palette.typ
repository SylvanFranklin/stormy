#import "colors.typ": colors

#let season = (
  spring: colors.spring,
  summer: colors.summer,
  autumn: colors.autumn,
  winter: colors.winter,
)

#let hero = (
  odysseus: colors.odysseus,
  menelaos: colors.menelaos,
  talthybius: colors.talthybius,
  paris: colors.paris + (action: rgb("#93640f"),),
  agapenor: colors.agapenor,
  teukros: colors.teukros,
  dmetor: colors.dmetor,
)

#let gift = (heavy: colors.heavy, medium: colors.medium, light: colors.light)

#let ui = (
  paper: rgb("#FCF8E7"),
  paper-deep: rgb("#f3ecd6"),
  ink: rgb("#171717"),
  ink-muted: rgb("#5a5246"),
  charcoal: colors.heavy,
  rule: black,
  accent: colors.light,
  fame-color: colors.categories.luxury-finished,
)

#let dark = (
  paper: gift.heavy,
  paper-deep: rgb("#303030"),
  ink: rgb("#ece3d1"),
  ink-muted: rgb("#b3a995"),
)

#let sea = (paper: rgb("#d0e5f4"), paper-deep: rgb("#bcd6ea"))

// The web game applies the remaining phase colors as CSS aliases.
#let phase-base = (
  trade: rgb("#FBDEAD"),
  turquoise: rgb("#1f8f8c"),
  oracle: rgb("#53BAD0"),
  inter-voyage: rgb("#40AAA8"),
  storm-light: rgb("#467eaa"),
  storm-dark: rgb("#16466f"),
)

#let phase = phase-base + (
  arrival: phase-base.turquoise,
  pre-voyage: phase-base.turquoise,
  encounter: season.spring,
  hosting: season.spring,
  helen: season.winter,
  paris-setup: hero.paris.dark,
  diplomacy: season.winter,
  sack: hero.odysseus.dark,
  repair: gift.heavy,
)

// Match the web game's sRGB mix with black for voyage weeks 1 to 4.
#let voyage = season.pairs().fold((:), (result, pair) => {
  let (name, base) = pair
  let weeks = range(4).map(week => {
    let shade = week * 20%
    color.mix((base, 100% - shade), (black, shade), space: rgb)
  })
  result.insert(name, weeks)
  result
})

#let detail = (
  sky-background: rgb("#c8deef"),
  board-parchment: rgb("#faf0df"),
  panel-text: rgb("#fff3e1"),
  phase-badge-text: rgb("#fff7e9"),
  card-view-text: rgb("#3a2418"),
  focus-gold: rgb("#b47b16"),
  die-ink: rgb("#27231f"),
  dark-page-text: rgb("#e7ddcb"),
  dark-page-border: rgb("#42403c"),
)

#let button(fill, ink: white) = (fill: fill, ink: ink)

#let theme-button = (
  doldrums: button(rgb("#2F7DB8")),
  shifting-wind: button(rgb("#606C8E")),
  fair-wind-and-smooth-seas: button(rgb("#6B1513"), ink: detail.panel-text),
  dioskouroi: button(rgb("#8A553A"), ink: detail.panel-text),
  leviathan: button(rgb("#384C60")),
  intercept: button(rgb("#5E3A08"), ink: detail.panel-text),
  hidden: button(rgb("#2B875C")),
  divine-patroness: button(rgb("#F1E6D0"), ink: rgb("#494030")),
  storm-reverses: button(rgb("#5AA7A0"), ink: rgb("#10302D")),
  repairs-at-sea: button(rgb("#6B618B")),
  sea-god: button(rgb("#70959F"), ink: rgb("#0F2229")),
  man-overboard: button(rgb("#171310"), ink: detail.panel-text),
  will-of-zeus: button(rgb("#525268")),
  kothar: button(rgb("#AE7452"), ink: rgb("#2B1608")),
  kinyras: button(rgb("#D39A3D"), ink: rgb("#2E2412")),
)

#let web-palette = (
  ui: ui,
  dark: dark,
  sea: sea,
  season: season,
  hero: hero,
  gift: gift,
  phase: phase,
  voyage: voyage,
  detail: detail,
  theme-button: theme-button,
)
