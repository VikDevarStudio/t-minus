# Design Entropy: How Many One-Off Design Values
**Phase:** E Accessibility and design (counting behind `accessibility-and-design.md` sections 6 and 8: tokens and one spacing scale)
**Applies when:** the app has a web or mobile UI with its own styles (CSS, SCSS, inline styles or Tailwind)
**Helper:** `node <skill-dir>/scripts/tminus.mjs design-entropy <project-dir>`

Why it matters: an app with 40 greys, 14 font sizes and 9 border radii looks unfinished even when each screen looks fine alone, and every new AI edit adds another one-off. Counting the values turns "it feels messy" into a number the owner can watch fall.

## What the helper counts
Distinct colours, font sizes, font weights, spacing values (margin, padding, gap), border radii, box shadows and button styles, across stylesheets, inline styles (HTML and JSX) and Tailwind classes. It prints:
- an entropy score from 0 (every category within a small token set) to 100 (far more one-off values than a design system would allow), and the Shannon entropy per category;
- the most used values per category and near-identical colour pairs (usually one colour typed twice);
- a proposed token set built from the values already used most (for example the 5 most used colours).

## Manual steps
1. Run the helper and show the owner the proposed token set. The owner picks the palette; the counts only suggest it.
2. Define the tokens once (CSS variables, a Tailwind theme, or a theme file in a mobile app): colours, a type scale, two or three weights, one spacing scale, two radii, one or two shadows, primary/secondary/danger buttons.
3. Replace the one-off values with the nearest token, screen by screen, and check each screen still looks right (contrast still passes, see the accessibility section).
4. Re-run the helper and compare the score and counts with the first run.

## Proving a fix
The score and the distinct counts fall on re-run, near-duplicate colour pairs are gone, and screenshots before and after show no unintended change.

## In the report
"Design entropy: before X/100, after Y/100", the counts per category before and after, and the token set that was applied.
