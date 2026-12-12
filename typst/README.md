# Typst Sources

- `outputs/`: Typst entrypoints intended to be compiled directly.
- `lib/`: Shared components, token renderers, config, and helpers imported by output files.
- `assets/`: Typst-local assets used by output files.
- [`rulebook/`](rulebook/README.md): Stormy Seas rulebook outline and instructions for adding graphics.

Generated PDFs and PNGs should go under the top-level `output/` directory.

## Compiling

Run Typst from the repository root and explicitly set that directory as the
Typst project root. The sources read shared data and artwork outside `typst/`,
so compiling without `--root .` causes Typst to reject those paths.

```sh
typst compile --root . typst/outputs/gift.typ output/gift.pdf
```

Files in `typst/lib/` are imported components, not standalone compile targets.

### Web gift value emphasis

Compile `gift.typ` with `gift-mode=web` for transparent individual token pages.
Use `gift-stack-count` to emphasize the corresponding cell of a multi-value
fame bar with a dark navy background behind its white number:

```sh
typst compile --root . --ppi 240 \
  --input gift-mode=web --input gift-slug=rhyton --input gift-stack-count=3 \
  typst/outputs/gift.typ output/rhyton-stack-3.png
```

`gift-slug` selects one gift; omit it to export all physical gifts with an output
pattern such as `output/gift-{p}.png`. Counts start at 1; 0 (the default) leaves
the bar neutral, and counts above the number of cells highlight the last cell.
Single-value gifts stay unchanged. Emphasis only applies in web mode, so print
outputs retain their existing appearance. The same two inputs (`gift-mode=web`
and `gift-stack-count`) also work with `gift-web.typ` and `gift-export.typ`.
These flags prepare images only; web stacking behavior is handled separately.

## Neovim preview

The repository's `.nvim.lua` exports `TYPST_ROOT` to the repository root for
`typst-preview.nvim`, including when Neovim starts in a project subdirectory.
Enable local configuration loading in your Neovim `init.lua`:

```lua
vim.opt.exrc = true
```

On the first launch, choose `view` at Neovim's trust prompt and run `:trust`
in the `.nvim.lua` buffer, then restart Neovim from this project. This machine's
configuration has already been enabled and this project's file trusted.
Use `:TypstPreview` (or the configured preview mapping) on an entrypoint in
`typst/outputs/`. Restart an already-running preview after loading the config.

To load the configuration immediately in an existing Neovim session, run
`:source .nvim.lua` from the repository root.

## Exporting individual cards

Export all Theme, Hospitality, Voyage, Helen Year, and Combat cards as 300 PPI PNGs:

```sh
python3 scripts/export_card_pngs.py
```

The files are written to `output/cards/<deck>/`. Fronts use the stable naming
scheme `<sequence>-<card-name>.png`, for example `001-intercept.png`. Theme,
Hospitality, Helen Year, and Combat each include one `back.png`; Voyage includes
`back-winter.png`, `back-spring.png`, `back-summer.png`, and `back-autumn.png`.

Pass one or more deck names to export a subset, and use `--ppi` or `--out` to
change the resolution or destination:

```sh
python3 scripts/export_card_pngs.py theme hospitality --ppi 600
```

Each selected deck directory is refreshed, removing stale PNGs from an older
export while leaving other deck directories untouched.

## Compiling card print sheets

Compile Theme, Hospitality, Voyage, Helen Year, and Combat as duplex-ready 3x3 PDF sheets:

```sh
python3 scripts/compile_card_prints.py
```

The PDFs are written to `output/card-print/`. The script always builds all
five decks because a complete build is fast.

## Combat dice faces

Refresh the master-sheet data with `python3 scripts/export_google_sheets_csv.py`,
then compile with `typst compile --root . typst/outputs/combat-dice.typ output/combat-dice.pdf`.
The sheet reads `data/combat-dice.csv`, imported from the workbook's `Combat-Dice` worksheet.
Faces default to 16 mm square. Use `--input dice-size-mm=14` to change their size
to match the printable area of the actual dice; print at 100% scale.

The broken spear, sword, shield and helmet, and the fist crop, are derived from
the intact artwork in `art/` by `python3 scripts/make_broken_dice_art.py`; rerun it
after changing those originals. `scripts/export_web_combat_dice.bash` exports each
face (via `--input layout=faces`) to `web/public/assets/combat-dice/` and writes
the face catalog `web/src/combat-dice.json`, used by trial combat.

The reference image was unavailable for pixel sampling, so the red backgrounds
are visual approximations; each blue matches its red's OKLCH lightness. Broken equipment faces use their matching artwork;
the shield-only image is separate from the original shield-and-spear artwork.

## Player ship sheets

Compile `typst/outputs/ship.typ` with the repository root (as above) to preview the player sheets, one per hero in `typst/lib/heroes.typ`. They use the pulled hero data in `data/heros.csv`. Run `scripts/export_ship_sheets.bash` to refresh the web images after editing the sheets; this requires Typst and `cwebp`. The sheets are displayed in the web app but do not yet track cargo or damage.

## Storm tokens

Compile `typst/outputs/storm-print.typ` with `typst compile --root . typst/outputs/storm-print.typ output/storm-print.pdf` to print one gift-sized storm marker. Use `--input storm-count=N` to print more copies. The web uses the same design.

## Web player and storm tokens

Compile the individual tokens at the same size and resolution as web gifts:

```sh
typst compile --root . --input export=true --ppi 120 typst/outputs/tokens.typ 'output/token-{p}.png'
```

Pages 1–7 are the player ships in hero order: red, green, blue, yellow, purple, olive, wine. Each export is 150 × 150 pixels with transparent corners. The ships have black circular backgrounds; the storm has a white one.

Pages 8–14 are ally markers, pages 15–21 are sacked markers, and pages 22–28 are fame markers, each in the same hero order. The storm, the hidden square, and the storm without a direction follow. Fame markers are round, the size of a Helen token, with a ring in the dark player color and a "25 Fame" bar; each player has three (`fame-tokens`). The back of each one (`fame-token-back`, `fame-token-backs`) is the same design with a "15 Fame" bar; it shows in the preview grid only, not in the web export. The markers use colored squares on transparent pages. Their shared renderer and player colors live in `outputs/tokens.typ`; the artwork is in `assets/art-low-res/`.

By default, `outputs/tokens.typ` displays all token designs in a grid, including in Typst preview. Pass `--input export=true` to produce the individual transparent pages instead.

Run `scripts/export_web_tokens.bash` to refresh the web app images. It writes `ally-<color>.webp`, `sacked-<color>.webp`, and `fame-<color>.webp` alongside the ship and storm images and requires Typst and `cwebp`.

Refresh the web theme cards and their schedule metadata after changing the theme
CSV or Typst design with `python3 scripts/export_web_themes.py`. This requires
Typst and `cwebp`; the CSV schedule column controls the playable-card highlight.

## Updating web assets

The web app serves generated files from `web/public/`; editing Typst or CSV
sources alone does not update them. Run these commands from the repository root
after updating the relevant data, artwork, or Typst design. Typst, Python 3,
and `cwebp` are required (the storm-token export also needs Pillow).

| Asset | Refresh command |
| --- | --- |
| Theme cards and schedule metadata | `python3 scripts/export_web_themes.py` |
| Hospitality cards and rules | `python3 scripts/export_web_hospitality.py` |
| Gift tokens, reference sheets, and catalog | `scripts/export_web_gifts.bash` |
| Player ships, storm, ally and sacked markers | `scripts/export_web_tokens.bash` |
| Damage and swept tokens | `scripts/export_web_storm_tokens.bash` |
| Helen and princess token backs | `scripts/export_web_helens.bash` |
| Player ship sheets | `scripts/export_ship_sheets.bash` |

Theme and hospitality exports use 240 PPI WebP images and refresh the relevant
entries in `web/cards.json`; hospitality rules and theme schedules are also
regenerated. Card filenames include their sequence, so changing card order or
counts changes URLs. Update the saved-room card migrations in `web/server.ts`
and `web/src/card-migration.ts` when URLs change so existing games continue to
work. Gift exports require `data/gift-pairs.csv`.

For other card decks, `python3 scripts/export_card_pngs.py <deck> --ppi 240`
produces named PNGs in `output/cards/<deck>/`. There is no automated web
catalog exporter for these decks: convert the fronts and backs to WebP under
`web/public/cards/<deck>/`, update the matching paths in `web/cards.json`, and
refresh any corresponding game metadata. See `web/README.md` for the voyage
and season data commands. Check the generated images and run the web tests and
build before committing and pushing the generated files along with the sources.
