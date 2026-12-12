#import "../lib/web-palette.typ": web-palette, phase-base

#let css-group(prefix, entries) = entries.pairs().map(((name, fill)) => (
  prefix + name, fill.to-hex(),
))

#let palette = web-palette
#let hero-css = palette.hero.pairs().fold((), (result, pair) => {
  let (name, entries) = pair
  result + css-group(name + "-", entries)
})

#metadata((
  css: css-group("season-", palette.season)
    + hero-css
    + css-group("gift-", palette.gift)
    + css-group("ui-", palette.ui)
    + css-group("dark-", palette.dark)
    + css-group("sea-", palette.sea)
    + css-group("phase-", phase-base),
  theme-buttons: palette.theme-button.pairs().map(((name, colors)) => (
    name, (upper(colors.fill.to-hex()), upper(colors.ink.to-hex())),
  )),
)) <web-colors>
