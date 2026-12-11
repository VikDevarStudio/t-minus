# Flight log: a tamper-evident record of what the run did
**Phase:** all phases
**Applies when:** the owner, a client or a grader wants to see exactly what the audit read, ran and changed
**Helper:** `node <skill-dir>/scripts/tminus.mjs flightlog add <project-dir> <kind> "<text>"`, `flightlog verify <project-dir>`, `flightlog files <project-dir>`

Why it matters: "I checked it" is not evidence. A log of every command, file read, file written and request sent shows what the audit actually covered, and a hash chain shows if the log was edited afterwards.

## Manual steps
1. As you work, add a line for each meaningful action: `flightlog add <dir> command "npm test"`, `read "server.js"`, `write "server.js -- added owner check"`, `request "GET /api/orders/2 as user B -> 403"`, `note "phase C done"`. Quote the text. For read and write, the text is the file path, optionally followed by ` -- ` and a note. Never log secret values; key-like strings and emails are masked anyway.
2. Each line in `.t-minus/flightlog.jsonl` holds the time, kind, text, `prev` (the previous line's hash) and `hash` (SHA-256 of this line's fields and `prev`).
3. At the end, run `flightlog verify <dir>`. It prints the head hash, or the first broken line: an edited line shows at that line, a removed, added or moved line shows at the next one. Write the head hash in the report: lines cut off the end are only visible against it (`verify --head <hash>`).
4. Run `flightlog files <dir>` and compare it with the ledger's `opened` list: a file in `opened` that the log never read needs a reason.
5. Like the seal, this shows edits; it is not a signature. Anyone who can rewrite the whole file can rebuild the chain, which is why the head hash goes in the report.

## Proving a fix
Not a check. `verify` returns 0 on an untouched log and 2 after any edit.

## In the report
The head hash and line count, and the number of files read and written.
