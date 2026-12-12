# Stormy Seas rulebook

Compile the outline from the repository root.

```sh
typst compile --root . typst/rulebook/rulebook.typ output/rulebook.pdf
```

In Neovim, open `typst/rulebook/rulebook.typ` and run `:TypstPreview`.
Use the repository root as the preview project root so Typst can read
the shared Typst files and the web artwork. The illustrations use WebP,
which requires Typst 0.14 or later in the preview compiler. On macOS,
`brew install tinymist` installs Tinymist. Set the preview plugin's
`dependencies_bin.tinymist` to the installed executable and restart Neovim
if the plugin still uses an older bundled compiler.

Edit the files in `chapters/`. Use `rulebook.typ` to change the chapter order.
The contents list comes from the chapter headings. Use a label on a heading
or figure to refer to it from another chapter.

Use `rules.typ` at the repository root for the earlier rules notes. Use
`typst/outputs/sequence-of-play.typ` for phase order and
`typst/outputs/rules.typ` for trial combat notes. The outline marks procedures
that still need a decision.

## Use web game colors

The rulebook uses the web game's cream paper and dark ink. Import
`web-palette` as `accents` in a chapter to use a named color.

```typst
#import "/typst/lib/web-palette.typ": web-palette as accents

#text(fill: accents.phase.diplomacy)[Diplomacy]
#rect(fill: accents.hero.paris.light, stroke: none, width: 12mm, height: 4mm)
```

Use `ui`, `dark`, and `sea` for interface colors. Use `season`, `phase`,
`hero`, and `gift` for game colors. Use `voyage` for the four week colors
in each season, in week order. For example, `accents.voyage.autumn.at(1)`
gives the color for autumn week 2. Use `detail` for the recurring colors
on the web game's palette page. Use `theme-button` for the `fill` and
`ink` of each theme card's play button.

See `typst/lib/web-palette.typ` for the names. After a change to a shared
color, run `python3 scripts/export_web_colors.py` to update the web game.

## Add a graphic

Import `game-figure` into the chapter. Use a path that starts at the repository
root. The caption identifies the component. Use `alt` to describe what the
graphic shows and `width` to change its size.

```typst
#import "../graphics.typ": game-figure

#game-figure(
  "/web/public/assets/tokens/ship-red.webp",
  [Red ship token.],
  alt: "A ship with red sails inside a round token.",
  width: 18mm,
) <red-ship>
```

Use `@red-ship` to refer to this figure in the text. Use files from
`web/public/assets/`, `web/public/cards/`, `web/public/gifts/`, or
`typst/assets/` for graphics available in a checkout. For a print proof,
use the same helper with a path to a high-resolution export. You can also
import a renderer from `typst/lib/` and put its content in a Typst `figure`.
