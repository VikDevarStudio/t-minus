# Import deck: messy files for the import test
**Phase:** C UX and flows (the import torture test in `ux-tests.md` section 14)
**Applies when:** the app imports CSV, spreadsheets, contacts or any uploaded table.
**Helper:** `node <skill-dir>/scripts/tminus.mjs import-deck <out-dir> [--kind csv] [--rows 50000]`

Why it matters: real import files come from Excel in another locale, an old export tool or a hand-edited sheet. An import that quietly reads "12,50" as 1250, swaps day and month, cuts a long name or stores garbled accents corrupts data nobody notices until much later. CSV cells that start with `=` can run as formulas when an export is opened in a spreadsheet.

## What the helper does
Writes into a new, empty folder (never into the project):

| File | Tests |
|---|---|
| 00-clean.csv | Control file; must import fully |
| 01-utf8-bom.csv | Byte-order mark before the header |
| 02-semicolon-comma-decimal.csv | `;` separator, `12,50` and `1.234,56` |
| 03-thousands-separators.csv | `1,234.56`, a no-break space thousands separator, `Rp 15.000` |
| 04-ambiguous-dates.csv | `03/04/2026`, `13/04/2026`, `04/13/2026` in one file |
| 05-excel-serial-dates.csv | `46115` (2026-04-03), `46115.5`, `########` |
| 06-renamed-reordered-headers.csv | Renamed, padded, reordered headers and an extra column |
| 07-duplicate-rows.csv | Exact duplicates and same key with a different price |
| 08-empty-lines-and-padding.csv | Blank lines, padding, trailing separators, a missing required field |
| 09-quoted-newline-and-quotes.csv | Newline, comma and doubled quotes inside a quoted field |
| 10-very-long-field.csv | A 200,000-character field |
| 11-large-50000-rows.csv | 50,000 rows (`--rows` changes it) |
| 12-truncated.csv | Cut off mid-row with an unclosed quote |
| 13-latin1.csv | Latin-1 / Windows-1252 accents |
| 14-mixed-encoding.csv | UTF-8 and Latin-1 rows in one file |
| 15-formula-cells.csv | Test strings starting with `=`, `+`, `-`, `@`, tab (CSV injection) |
| 16-wrong-types.csv | Text in numbers, negative quantity, NaN, 2026-02-30, bad email |
| 17-crlf-and-mixed-line-endings.csv | CRLF with one bare CR |
| 18-header-only-and-empty.csv | Header and no rows |

Plus `README.md` (what each file tests and what a correct import does) and `expected.json` (row counts and exact values to compare with what was stored). The formula file holds test strings only; its link points to a reserved `.invalid` name.

## Manual steps
1. **Use a local copy with test data** (`tminus.mjs sandbox`). Never import into a live system.
2. **Map the columns.** The deck uses `sku, name, email, price, quantity, date`. If the app's import expects other columns, rename the headers in a copy of the deck (keep the values), or fill the app's own template with the same values.
3. **Import each file through the app's real path** (the upload screen or the import endpoint the screen calls), as a normal user and, if imports are admin-only, as admin.
4. **Read what was stored**, not just the message: open the records or query the local database, and compare with `expected.json` (counts and exact values such as `12.50`, the accented name from 13-latin1.csv and `2026-04-03`).
5. **Export and re-import.** Export the imported data to CSV, open the formula rows: they must be neutralised (prefixed with `'` or refused). Import the same file twice: rows must not double.
6. Record each file: accepted / refused with a per-row message / partial / crash / garbled, and the stored values that differ.

## Proving a fix
Re-run the same files on the fixed copy. Pass line: every value is either stored exactly or refused with a message naming the row and column; no crash, no hang on the large file, no silent partial import, no replacement characters, formulas neutralised on export, re-import doesn't double rows.

## In the report
One table: file, result, what went wrong (with the stored value), severity. Silent value changes (money, dates, quantities) are HIGH; crashes and hangs are MEDIUM to HIGH; a clear refusal is fine.
