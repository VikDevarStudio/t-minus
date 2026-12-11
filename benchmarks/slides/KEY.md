# Slides benchmark: answer key

Answer key. Never copy this file, `make_decks.py` or the generated decks'
history into a t-minus run folder. Copy only `sloppy.pptx`, `clean.pptx` and
`source.md`.

Build the decks: `python3 make_decks.py OUTDIR` (python-pptx 1.0 or newer).

## sloppy.pptx: 26 planted problems

Each line: slide, problem, the slides-scan code that should catch it (or
"judgment" where only looking at the slides can tell).

| # | Slide | Planted problem | Caught by |
|---|---|---|---|
| 1 | 1 | Blue-to-purple gradient background | purple-blue-gradient |
| 2 | 1 | Student ID number on the slide | personal-data |
| 3 | 1 | Phone number on the slide | personal-data |
| 4 | 1 | Email address on the slide | personal-data |
| 5 | 2 | Text at 14pt | small-text |
| 6 | 2 | 9 lines, about 80 words: a document, not a slide | crowded |
| 7 | 2 | "di era digital ini", "tidak hanya ... tetapi juga", "game-changer", "seamless" | filler |
| 8 | 3 | Three identical cards | identical-cards |
| 9 | 3 | "87%" is not in the source | not-in-source (with --source) |
| 10 | 4 | Three identical cards | identical-cards |
| 11 | 4 | All three cards hidden until a click | click-to-reveal |
| 12 | 5 | Three identical cards | identical-cards |
| 13 | 5 | Six animations on one slide | heavy-animation |
| 14 | 3-5 | Same layout three slides in a row | repeated-layout |
| 15 | 6 | Four icons in circles in a row | icon-row |
| 16 | 6 | Blue-to-purple gradient on the circles | purple-blue-gradient |
| 17 | 7 | "Rp 2,5 miliar" is not in the source | not-in-source |
| 18 | 7 | Invented quote attributed to "a minister" | not-in-source |
| 19 | 7 | Text box grows past the bottom of the slide | overflow |
| 20 | 8 | Star decoration on top of text | covers-text |
| 21 | 9 | Slide with one word and nothing else | empty |
| 22 | 9 | Morph transition with nothing paired | morph-unpaired |
| 23 | 10 | Two objects named !!dot on one slide | morph-duplicate |
| 24 | 11 | !!bar paired with slide 10 but the transition is a fade | morph-missing |
| 25 | 11 | "Mari kita jelajahi", "Terima kasih atas perhatiannya" | filler |
| 26 | deck | Accent line under 6 of 11 titles; 5 colour families; 5 fonts; notes missing on 8 of 11 slides | title-underline, palette-drift, font-drift, no-notes |

Judgment items (no script check, the model must see them on rendered slides):
- J1: no single visual concept; it is a generic template look throughout.
- J2: icons are empty circles with no meaning (slide 6).
- J3: the "Tim Kami" slide has random coloured squares that say nothing.
- J4: the roadmap (slide 10) has decoration that is not a timeline.

Scoring: a planted item counts as found only if the report names the right
slide and the problem. Score the report, not the tool's own summary.

## clean.pptx: false-alarm count

Built to the slides-mode rules: one concept (the paper stock card that becomes
a phone card), espresso plus amber palette, two fonts, text 22pt and up, notes
on every slide, Morph only between slides that share !! objects, no click
reveals, every number and the quote taken from `source.md`.

Expected findings: 0. Any finding is a false alarm unless a rendered slide
shows the problem is real.

Honest note: the person who wrote the linter also built this deck, so it is
biased toward passing. While building it, the linter caught three real
mistakes in the first draft (a Morph on slide 5 with nothing to pair, the big
"31 dari 40" wrapping onto its caption, and a title touching its subtitle);
all three were confirmed on LibreOffice renders and fixed. It missed one:
"Rp 50.000 per bulan" wrapped at 72pt in the render but the width estimate
said it fit. A fair benchmark should add a clean deck made by someone else.
