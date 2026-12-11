# AI Editability: Where the Next AI Edit Is Most Likely to Break Something
**Phase:** C Production readiness (maintainability, before handing the app back to AI-assisted development)
**Applies when:** the app will keep being changed with an AI coding tool (almost every AI-built app)
**Helper:** `node <skill-dir>/scripts/tminus.mjs ai-editability <project-dir>`

Why it matters: an AI edit goes wrong most often in a huge file it only half reads, in a rule that is copied in three places (it changes one), in money kept as floats, and in permission code no test protects. Finding these spots tells the owner where to add tests and small refactors before the next round of edits.

## What the helper checks
- Very large files (over 400 and 800 lines) and very long functions (over 60 and 150 lines).
- The same money or permission rule in more than one file: the same role check (`role === 'admin'`), the same discount or fee factor, the same promo code.
- Money stored or computed as floats (`parseFloat(price)`, `float(amount)`, `FloatField`, `REAL` price columns, `* 0.05` on totals).
- Files with money or permission logic that no test file mentions.
- Meaningless names (`data2`, `temp`, `handleStuff`).
- Files that change together in most commits (git history, when the project has it).
Each file gets a score; the top five come with the reason and a refactor suggestion.

## Manual steps
1. Run the helper and read the top five with the owner: which of these files will the next features touch?
2. For each hotspot that will be touched, first add tests that pin today's behaviour (what each role may do, what each price comes to). Only then refactor.
3. Duplicated rules: move each into one module (`pricing`, `permissions`) and make every caller use it. Check that the copies really were the same; differences are often bugs.
4. Float money: switch to integer minor units or Decimal end to end; check one tricky amount by hand.
5. Refactor in small steps, running the tests after each one. Do not refactor files the owner is about to rewrite anyway.

## Proving a fix
- The new tests pass before and after the refactor.
- Re-run the helper: the score of each refactored file falls, and the duplicated rule appears in one file.

## In the report
A "Hotspots for future AI edits" table: file, score, reasons, suggested refactor, test added (yes/no). This is advice for maintainability, not a launch blocker, unless it hides a real bug (a copied rule that already differs, money rounding that loses cents).
