# Refresh card data

The master workbook can be read directly from Microsoft Excel on macOS. Open
`Stormy Seas New Master Sheet.xlsx` in Excel, install `xlwings` in a Python
environment, then run from the repository root:

```sh
python3 -m pip install xlwings
python3 scripts/export_workbook_csv.py --excel
```

The Excel workbook must contain the `themes`, `hospitality`, `gifts`, `combat`,
`helen year`, `experts`, `heroes`, and `voyage` worksheets. The importer reads
current values, including unsaved edits, and maps these sheets to the existing
CSV filenames in `data/`. It applies the same CSV cleanup and gift-pair
regeneration as the saved workbook export. Numeric Excel cells are rounded to the
nearest integer in the CSV, with half values rounded away from zero; text cells
are preserved.
To test an export without changing the repository, use `--output /path/to/dir`.
A different open workbook name can be supplied after `--excel`.

The workbook's **Gift definitions** sheet has one row per gift face. Its
**Gift pairs** sheet lists each physical token as Front, Back, and Quantity;
repeat a pair by increasing Quantity. Use `Sea People` for the Sea Peoples
reverse, `Baboon` for the unscored artwork, and the same gift name on both
sides for a self-backed token. Gift quantities count faces, except a
self-backed token counts once. The importer checks all quantities before
building the print data. Keep the old `gifts` sheet as a historical backup;
edit the two new sheets instead. Older workbooks without either new sheet
still use the legacy inferred pairing.

The definition columns retain the existing category and ring codes and
scoring values. `Quantity` is the number of copies of that face, not the
number of rows in Gift pairs. `Fame 1` through `Fame 4` are the printed values
for increasing stack sizes. The Baboon row describes the artwork on Cat's
reverse and is not counted as a separate gift face. Names must match between
the two sheets; the importer checks the pair table before replacing CSVs.

The `damage-tokens` sheet describes physical pieces with Front, Back, and
Quantity. Use Heavy, Medium, Light, or Swept on each face. Swept cannot be on
both sides. Studio's Damage pairs view
shows each pair, and Damage tokens provides the paired print sheet. The web
bowl counts each damage weight once per token, so Heavy/Heavy or Light/Light
is one token.

To pull a saved or shared workbook instead:

```sh
python3 scripts/export_workbook_csv.py --xlsx "<workbook path or sharing link>"
```
