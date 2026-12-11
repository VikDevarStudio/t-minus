// t-minus tool: import-deck (idea #231, "import torture test").
// Writes a deck of messy CSV files into a new folder: byte-order mark,
// semicolons and comma decimals, thousands separators, ambiguous and
// Excel-serial dates, renamed and reordered headers, duplicates, blank lines,
// quoted newlines, a very long field, a 50,000-row file, a truncated file,
// Latin-1 and mixed encodings, and formula-looking cells for CSV injection
// tests. A README in the deck says what each file tests and what a correct
// import does. The agent feeds these to the app's real import on a local copy.
// Writes only into the folder it is given. Zero dependencies.

import fs from 'node:fs';
import path from 'node:path';
import { args } from './_lib.mjs';

export const meta = {
  name: 'import-deck',
  idea: '#231',
  kind: 'tool',
  summary: 'Write a deck of messy CSV import files (encodings, separators, dates, duplicates, huge, broken, formula cells) with a README of expected behaviour',
  usage: 'node tminus.mjs import-deck <out-dir> [--kind csv] [--rows 50000] [--json]',
};

const HEAD = ['sku', 'name', 'email', 'price', 'quantity', 'date'];
const NAMES = ['Kopi Susu', 'Teh Manis', 'Roti Bakar', 'Croissant', 'Matcha Latte', 'Es Jeruk', 'Bagel', 'Donat', 'Pisang Goreng', 'Air Mineral'];
const csv = (rows, sep = ',', eol = '\n') => rows.map((r) => r.map((c) => cell(String(c), sep)).join(sep)).join(eol) + eol;
function cell(v, sep) { return /[\x22\n\r]/.test(v) || v.includes(sep) ? '\x22' + v.replace(/\x22/g, '\x22\x22') + '\x22' : v; }
function row(i) { return ['SKU-' + String(1000 + i), NAMES[i % NAMES.length], 'buyer' + i + '@example.com', (5 + (i % 40) * 0.25).toFixed(2), String(1 + (i % 9)), '2026-0' + (1 + (i % 9)) + '-1' + (i % 10)]; }

// Each entry: file name, what it tests, what a correct import does, expected outcome, and its bytes.
export function deck(rowsBig = 50000) {
  const files = [];
  const add = (name, tests, must, expect, data) => files.push({ name, tests, must, expect, data: Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8') });
  const base = [HEAD, ...Array.from({ length: 5 }, (_, i) => row(i))];

  add('00-clean.csv', 'The control file: plain UTF-8, comma separated, ISO dates.', 'Import all 5 rows exactly. If this fails, the other results mean nothing.', { ok: 5, errors: 0 }, csv(base));
  add('01-utf8-bom.csv', 'A UTF-8 byte-order mark before the header (Excel "CSV UTF-8" adds one).', 'Read the first column as "sku", not "\\uFEFFsku"; import all 5 rows.', { ok: 5, errors: 0 }, Buffer.concat([Buffer.from([0xEF, 0xBB, 0xBF]), Buffer.from(csv(base))]));
  add('02-semicolon-comma-decimal.csv', 'European Excel export: semicolon separator and comma decimals ("12,50").', 'Either detect the separator and read 12,50 as 12.50, or refuse the file with a clear message. Never store 1250 or 12.', { ok: 3, errors: 0, values: { 'SKU-2001.price': '12.50', 'SKU-2002.price': '1234.56' } },
    csv([HEAD, ['SKU-2001', 'Kopi Susu', 'a@example.com', '12,50', '2', '2026-03-04'], ['SKU-2002', 'Teh Manis', 'b@example.com', '1.234,56', '1', '2026-03-05'], ['SKU-2003', 'Roti', 'c@example.com', '0,99', '3', '2026-03-06']], ';'));
  add('03-thousands-separators.csv', 'Thousands separators in numbers: "1,234.56", "1 234.56" and "Rp 15.000".', 'Parse them to the right number or refuse that row with an error that names the row and column. Never truncate "1,234.56" to 1.', { ok: 0, errorsOrExact: 3, values: { 'SKU-3001.price': '1234.56', 'SKU-3002.price': '1234.56', 'SKU-3003.price': '15000' } },
    csv([HEAD, ['SKU-3001', 'Grinder', 'a@example.com', '1,234.56', '1', '2026-03-04'], ['SKU-3002', 'Kettle', 'b@example.com', '1\u00a0234.56', '1', '2026-03-04'], ['SKU-3003', 'Beans', 'c@example.com', 'Rp 15.000', '1', '2026-03-04']]));
  add('04-ambiguous-dates.csv', 'Dates that read differently by locale: 03/04/2026 (3 April or 4 March), 13/04/2026 (only day-first works), 04/13/2026 (only month-first works).', 'Use one declared date format for the whole file. Refuse the rows that don\x27t fit it, with a per-row error. Never guess per row, never swap day and month silently.', { ambiguous: true, note: 'rows 1 and 2 cannot both be valid under one format' },
    csv([HEAD, ['SKU-4001', 'A', 'a@example.com', '1.00', '1', '03/04/2026'], ['SKU-4002', 'B', 'b@example.com', '1.00', '1', '13/04/2026'], ['SKU-4003', 'C', 'c@example.com', '1.00', '1', '04/13/2026'], ['SKU-4004', 'D', 'd@example.com', '1.00', '1', '2026-04-03']]));
  add('05-excel-serial-dates.csv', 'Excel serial dates (46115 is 2026-04-03 in the 1900 date system; 46115.5 adds noon) and a date shown as ########.', 'Convert serials with the 1900 system (or refuse them clearly); refuse ######## with a per-row error. Never store 46115 as a year or a text date.', { ok: 2, errors: 1, values: { 'SKU-5001.date': '2026-04-03' } },
    csv([HEAD, ['SKU-5001', 'A', 'a@example.com', '1.00', '1', '46115'], ['SKU-5002', 'B', 'b@example.com', '1.00', '1', '46115.5'], ['SKU-5003', 'C', 'c@example.com', '1.00', '1', '########']]));
  add('06-renamed-reordered-headers.csv', 'Headers renamed, re-cased, padded and reordered, plus an extra unknown column: " E-mail Address ", "Product Name", "QTY", "Unit Price (USD)", "Notes".', 'Map known headers by name (or ask the user to map them); report unknown columns; never import by position when the headers say otherwise (price must not land in quantity).', { ok: 2, errors: 0, values: { 'SKU-6001.price': '4.50', 'SKU-6001.quantity': '2' } },
    csv([['Date', ' E-mail Address ', 'QTY', 'Product Name', 'Unit Price (USD)', 'SKU', 'Notes'], ['2026-03-04', 'a@example.com', '2', 'Kopi Susu', '4.50', 'SKU-6001', 'gift'], ['2026-03-05', 'b@example.com', '1', 'Teh Manis', '3.00', 'SKU-6002', '']]));
  add('07-duplicate-rows.csv', 'The same row three times, and two rows with the same SKU but different prices.', 'Report duplicates with their row numbers and apply one documented rule (skip, update or refuse). Importing the same file twice must not double the data.', { duplicatesOf: 'SKU-7001', conflictOn: 'SKU-7002' },
    csv([HEAD, row(70), row(70), row(70), ['SKU-7002', 'Bagel', 'x@example.com', '2.00', '1', '2026-03-04'], ['SKU-7002', 'Bagel', 'x@example.com', '9.00', '1', '2026-03-04']]).replace(/SKU-1070/g, 'SKU-7001'));
  add('08-empty-lines-and-padding.csv', 'Blank lines, a whitespace-only line, trailing separators, spaces around values, and a row with a missing required field.', 'Skip truly blank lines; trim or refuse padded values consistently; refuse the row with the empty email with a per-row error.', { ok: 3, errors: 1 },
    'sku,name,email,price,quantity,date\n\nSKU-8001, Kopi Susu , a@example.com ,4.00,1,2026-03-04,\n   \nSKU-8002,Teh,b@example.com,3.00,1,2026-03-04\nSKU-8003,Roti,,2.00,1,2026-03-04\n\n\nSKU-8004,Donat,d@example.com,1.50,2,2026-03-04\n\n');
  add('09-quoted-newline-and-quotes.csv', 'A quoted field holding a newline, a comma, and doubled quotes ("" inside quotes).', 'Read 3 rows, not 4; keep the newline and the quote characters in the name exactly.', { ok: 3, errors: 0, values: { 'SKU-9001.name': 'Kopi\nSusu, large', 'SKU-9002.name': 'The \x22Best\x22 Bagel' } },
    csv([HEAD, ['SKU-9001', 'Kopi\nSusu, large', 'a@example.com', '4.00', '1', '2026-03-04'], ['SKU-9002', 'The "Best" Bagel', 'b@example.com', '2.00', '1', '2026-03-04'], ['SKU-9003', 'Plain', 'c@example.com', '1.00', '1', '2026-03-04']]));
  add('10-very-long-field.csv', 'A 200,000-character name in one row.', 'Refuse the row with a length error (or store it whole if the column allows it). Never cut it silently, never crash or hang.', { ok: 1, errors: 1 },
    csv([HEAD, ['SKU-1001', 'x'.repeat(200000), 'a@example.com', '1.00', '1', '2026-03-04'], ['SKU-1002', 'Normal', 'b@example.com', '1.00', '1', '2026-03-04']]));
  add('11-large-' + rowsBig + '-rows.csv', rowsBig + ' valid rows (about ' + Math.round((rowsBig * 62) / 1048576) + ' MB).', 'Finish without timing out or running out of memory, or refuse with a clear size limit before starting. Show progress; a partial import must be all-or-nothing or say exactly which rows were saved.', { ok: rowsBig, errors: 0 },
    csv([HEAD, ...Array.from({ length: rowsBig }, (_, i) => row(i + 20000))]));
  add('12-truncated.csv', 'A file cut off in the middle of a row, with an unclosed quote.', 'Refuse the file (or the broken last row) with an error that says the file looks cut off. Never import half a row.', { ok: 2, errors: 1 },
    'sku,name,email,price,quantity,date\nSKU-1201,Kopi,a@example.com,4.00,1,2026-03-04\nSKU-1202,Teh,b@example.com,3.00,1,2026-03-04\nSKU-1203,"Roti Bak');
  const latin = 'sku,name,email,price,quantity,date\nSKU-1301,Caf\xe9 cr\xe8me,a@example.com,4.00,1,2026-03-04\nSKU-1302,Jalape\xf1o,b@example.com,3.00,1,2026-03-04\nSKU-1303,M\xfcsli,c@example.com,2.00,1,2026-03-04\n';
  add('13-latin1.csv', 'Windows-1252 / Latin-1 bytes (old Excel "CSV" save) for \u00e9, \u00e8, \u00f1, \u00fc.', 'Detect the encoding or refuse the file; names must read "Caf\u00e9 cr\u00e8me", never "Caf\ufffd" or "Caf\u00c3\u00a9".', { ok: 3, errors: 0, values: { 'SKU-1301.name': 'Caf\u00e9 cr\u00e8me' } }, Buffer.from(latin, 'latin1'));
  add('14-mixed-encoding.csv', 'Some rows UTF-8 and some Latin-1 in one file (two exports pasted together).', 'Refuse the file or the bad rows with an encoding error naming the rows. Never store replacement characters (\ufffd).', { ok: 'some', errors: 'some' },
    Buffer.concat([Buffer.from('sku,name,email,price,quantity,date\nSKU-1401,Caf\u00e9,a@example.com,4.00,1,2026-03-04\n', 'utf8'), Buffer.from('SKU-1402,Caf\xe9,b@example.com,4.00,1,2026-03-04\n', 'latin1')]));
  add('15-formula-cells.csv', 'TEST STRINGS for CSV injection: cells starting with =, +, -, @, tab and carriage return, including =HYPERLINK(...) to a reserved .invalid domain. They are harmless test data, not real links.', 'Store them as plain text. Any export back to CSV/Excel must neutralise them (prefix a single quote or refuse), so opening the export runs nothing.', { ok: 6, errors: 0, exportMustNeutralise: true },
    csv([HEAD,
      ['SKU-1501', '=HYPERLINK("http://test.invalid/t-minus-test","TEST STRING click")', 'a@example.com', '1.00', '1', '2026-03-04'],
      ['SKU-1502', '+1+1 TEST STRING', 'b@example.com', '1.00', '1', '2026-03-04'],
      ['SKU-1503', '-2+3 TEST STRING', 'c@example.com', '1.00', '1', '2026-03-04'],
      ['SKU-1504', '@SUM(1+1) TEST STRING', 'd@example.com', '1.00', '1', '2026-03-04'],
      ['SKU-1505', '\t=1+1 TEST STRING', 'e@example.com', '1.00', '1', '2026-03-04'],
      ['SKU-1506', '=1+1 TEST STRING', 'f@example.com', '1.00', '1', '2026-03-04']]));
  add('16-wrong-types.csv', 'Text in a number column, a negative quantity, NaN, an impossible date (2026-02-30) and a bad email.', 'Refuse each bad row with a per-row error naming the column; import the one good row. Never coerce "abc" to 0 or NaN.', { ok: 1, errors: 5 },
    csv([HEAD, ['SKU-1601', 'A', 'a@example.com', 'abc', '1', '2026-03-04'], ['SKU-1602', 'B', 'b@example.com', '1.00', '-3', '2026-03-04'], ['SKU-1603', 'C', 'c@example.com', 'NaN', '1', '2026-03-04'], ['SKU-1604', 'D', 'd@example.com', '1.00', '1', '2026-02-30'], ['SKU-1605', 'E', 'not-an-email', '1.00', '1', '2026-03-04'], ['SKU-1606', 'F', 'f@example.com', '1.00', '1', '2026-03-04']]));
  add('17-crlf-and-mixed-line-endings.csv', 'Windows CRLF line endings, with one bare CR row (old Mac) in the middle.', 'Import 3 rows; no stray \\r at the end of the last column (dates must parse).', { ok: 3, errors: 0 },
    'sku,name,email,price,quantity,date\r\nSKU-1701,A,a@example.com,1.00,1,2026-03-04\r\nSKU-1702,B,b@example.com,1.00,1,2026-03-04\rSKU-1703,C,c@example.com,1.00,1,2026-03-04\r\n');
  add('18-header-only-and-empty.csv', 'A file with only the header row.', 'Say "no rows to import"; never report success with 0 rows as if something happened, never crash.', { ok: 0, errors: 0 }, 'sku,name,email,price,quantity,date\n');
  return files;
}

function readme(files) {
  const L = [];
  L.push('# t-minus import deck');
  L.push('');
  L.push('Messy CSV files for testing an app\x27s import on a LOCAL COPY with test data. Never upload them to a live system.');
  L.push('Every file uses the columns sku, name, email, price, quantity, date (06 renames them on purpose). Map them to the app\x27s import format if it differs.');
  L.push('');
  L.push('The rule for every file: the import either reads each value correctly or refuses it with an error that names the row and column. It never changes a value silently (12,50 becoming 1250, 03/04 swapping day and month, a name cut short, an encoding turned into \ufffd).');
  L.push('');
  L.push('| File | What it tests | What a correct import does |');
  L.push('|---|---|---|');
  for (const f of files) L.push('| ' + f.name + ' | ' + f.tests.replace(/\|/g, '/') + ' | ' + f.must.replace(/\|/g, '/') + ' |');
  L.push('');
  L.push('expected.json lists the expected row counts and a few exact values per file, to compare with what the app stored.');
  L.push('15-formula-cells.csv holds TEST STRINGS only: the HYPERLINK points to a reserved .invalid name that never resolves.');
  return L.join('\n') + '\n';
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help || !pos[0]) { process.stdout.write(meta.usage + '\n' + meta.summary + '\n'); return opt.help ? 0 : 1; }
  const kind = typeof opt.kind === 'string' ? opt.kind : 'csv';
  if (kind !== 'csv') { process.stderr.write('import-deck: only --kind csv is built so far (Excel files need a library this zero-dependency tool does not have; save 00-clean.csv as .xlsx by hand to test Excel import)\n'); return 1; }
  const out = path.resolve(pos[0]);
  if (fs.existsSync(out) && fs.readdirSync(out).length) { process.stderr.write('import-deck: ' + out + ' is not empty; give a new folder\n'); return 1; }
  const rows = Math.max(10, Math.min(1000000, Number(opt.rows) || 50000));
  const files = deck(rows);
  fs.mkdirSync(out, { recursive: true });
  for (const f of files) fs.writeFileSync(path.join(out, f.name), f.data);
  fs.writeFileSync(path.join(out, 'README.md'), readme(files));
  const expected = {};
  for (const f of files) expected[f.name] = f.expect;
  fs.writeFileSync(path.join(out, 'expected.json'), JSON.stringify(expected, null, 2) + '\n');
  if (opt.json) process.stdout.write(JSON.stringify({ tool: 'import-deck', out, files: files.map((f) => ({ name: f.name, bytes: f.data.length })) }, null, 2) + '\n');
  else process.stdout.write('t-minus import-deck: wrote ' + files.length + ' CSV files, README.md and expected.json to ' + out + '\n  Feed each file to the app\x27s real import on a local copy and compare what was stored with expected.json.\n');
  return 0;
}
