# Slides: decks that do not look AI-made

Part of the t-minus skill. Runs only in **slides** mode. It never touches application code.

A deck made in one shot by an AI tool looks like every other one: a blue-to-purple gradient, three identical cards, a row of icons in circles, an accent line under every title, and numbers nobody can source. Slides mode does two jobs:

- **Audit** an existing `.pptx`: find generic design, AI slop, made-up content and mechanical faults, slide by slide, each with a concrete fix.
- **Build or redesign** a deck in stages: a written design plan first, the user's approval, then the file.

The user decides every design question. Suggest, show options, and ask before each decision; never pick a concept, palette or structure and build it without their yes.

## Tools

- **Helper:** `node <skill-dir>/scripts/tminus.mjs slides-scan deck.pptx [--source notes.md] [--max-mb 25] [--json]`. It reads the file only and reports the measurable problems below. Pass the user's source material with `--source` so every number and quote on a slide is checked against it.
- **Rendering:** look at every slide, never only the XML. Convert with LibreOffice (`soffice --headless --convert-to pdf deck.pptx`, then `pdftoppm -r 80 -png deck.pdf slide`) and view the images. Where the environment has a pptx skill (for example Anthropic's `pptx` skill), use its scripts for reading, rendering and validating instead; it is the better tool for building `.pptx` files.
- **Building:** `pptxgenjs` (Node) or `python-pptx` (Python), or the pptx skill's workflow. Transitions such as Morph and some animations need a small edit of the slide XML after the library writes the file; check the result opens without a repair prompt (the pptx skill's validator, or a LibreOffice round trip).

Where none of these can run, audit from the slide text and XML and say in the report which checks were not possible.

## Audit

Run the helper first, then render and look at each slide. Report per slide.

### What the helper measures

| Check | Why it matters |
|---|---|
| Blue-to-purple gradient (and other gradients) | The most common look of AI-made decks |
| Same-size circles in a row (icons in circles) | Stock layout that says nothing about the topic |
| Three or more identical cards side by side | The default AI content layout |
| Accent line under most titles | Stock decoration |
| Palette drift: more than one dominant colour family plus one accent | No colour concept |
| Font drift: more than two fonts set by hand | No type system |
| Text under 18pt | Unreadable from the back of the room |
| Text that runs past its box or off the slide (estimated) | Broken slide; confirm on the render |
| Crowded (over about 80 words, or more than 7 lines in one box) or empty slides | A document pasted into slides, or a slide with nothing on it |
| Same layout and decoration three slides in a row | Monotony |
| Decoration drawn on top of text | Text covered |
| Personal data: email, phone, student or national ID numbers | Shared decks leak it |
| Filler phrases (English and Indonesian lists, such as "in today's digital age", "let's dive in", "di era digital ini", "mari kita jelajahi", "tidak hanya ... tetapi juga") | Generic AI writing |
| Numbers and quotes not in the source (with `--source`) | Made-up data |
| Missing speaker notes | The presenter has no script |
| Text hidden until a click; more than four animations on a slide; animation on most slides | Content the audience misses, motion as decoration |
| Morph: a Morph transition with no `!!` pair, `!!`-named objects paired but no Morph, two objects with one `!!` name on a slide | Morph that fades instead of moving, or pairs the wrong object |
| File size over the target; pictures over 2 MB | Hard to send and slow to open |

The helper's width estimates are approximate, so confirm every overflow on the render before reporting it, and look for wrapping it missed (large bold headings wrap earlier than the estimate).

### What only looking can judge

- **One specific visual concept.** A strong deck has one idea that belongs to its topic (a coffee deck built around a paper stock card, a climate deck around a thermometer line), carried through every slide. Name the concept you see, or say there is none.
- Images and icons that fit the topic, or generic stock pictures and empty shapes.
- Hierarchy: one clear focal point per slide.
- Empty space that feels designed, or empty space that feels unfinished; space that should be filled with a relevant element (a diagram, a real photo, a number from the source), never with decoration.
- Whether each slide carries one idea, and whether the titles tell the story when read alone.
- Made-up content the helper cannot see without a source: statistics, quotes, logos of customers or partners, testimonials. Ask the user for the source of each; never keep a number nobody can trace.

### Audit report

Write `SLIDES_AUDIT.md` next to the deck (or in the project root):

1. One line on the deck: slide count, file size, the visual concept (or "none"), the palette and fonts found.
2. Whole-deck findings, then a section per slide: each finding with severity, what is wrong and a concrete fix ("Replace the three cards with a before/after: paper notebook on the left, phone on the right"), never "improve the design".
3. Numbers and quotes to check, with the source each needs.
4. What was not checked (for example, no renderer available).
5. One question: whether the user wants a redesign, and if so, the next step is the design plan below.

Severity: personal data, made-up numbers or quotes, covered or overflowing text and text under 12pt are HIGH; slop patterns, drift, small text, click-hidden content, heavy animation and Morph faults are MEDIUM; missing notes, repeated layouts and file size are LOW.

Change nothing in the deck during an audit.

## Build or redesign, in stages

### Stage 1: design plan, then wait

Ask first for what is missing: the audience, the talk length, the source material (the only place numbers and quotes may come from), the language, any brand colours or template that must be used, and the file size limit. Then write `design.md` with:

- **Big visual concept**: one idea that belongs to this topic and runs through the deck, in two sentences. Offer two or three concepts if the user has not chosen, each with one line on how it would look.
- **Palette**: one dominant colour, one accent and neutrals, as hex codes, with where each is used. Never a blue-to-purple gradient by default.
- **Fonts**: one heading font and one body font, with sizes (body text 18pt or more, 24pt or more for most text).
- **Decoration motif**: one small element from the concept (a torn edge, a tally mark, a grid), used sparingly.
- **Slide list**: for each slide, the title (a full sentence that makes the point), the layout, the short content, and the speaker notes. Vary layouts with the content: big number, quote, chart, comparison, picture, diagram, timeline.
- **Morph chain**: which consecutive slides share objects, and the `!!` name of each shared object (for example `!!card` on slides 1, 2 and 5). Bigger moves at section changes; a plain fade between slides that share nothing. Each `!!` name is used by exactly one object per slide, and a Morph slide always shares at least one `!!` object with the slide before it.
- **Animation plan**: content is visible when each slide opens; a click reveal only where a build-up explains something (steps of a process), and never more than two or three on a slide.
- **Numbers and quotes**: every one listed with its line in the source.
- **File size target** (default 25 MB) and how pictures will be sized.

Show `design.md` and ask the user to approve or change it. **Do not build anything until they approve.** If they change the concept or the slide list, update `design.md` and ask again.

### Stage 2: build

Build the `.pptx` from the approved `design.md`, offline:

- Use the theme for the palette and fonts so the user can restyle it in PowerPoint.
- Name every Morph object with its `!!` name on each slide; set the Morph transition (with a fade fallback for apps that do not support it) on the second slide of each pair, and a fade elsewhere.
- Put content on screen when the slide opens; add only the click reveals listed in the plan.
- Write the speaker notes from `design.md` into each slide's notes.
- Use native charts and tables for data so the user can edit them; never a picture of a chart that PowerPoint can draw.
- Fill empty space with an element that carries the point (a diagram, a real photo the user supplied or approved, a number from the source), never with decoration for its own sake.
- Keep pictures at the size they are shown; stay under the file size target.

### Stage 3: check before handing over

1. Run `slides-scan` on the new deck with `--source`. Every HIGH and MEDIUM finding is fixed or explained.
2. Render every slide and look at each one: overflow, wrapping, overlap, contrast, and whether the concept reads.
3. Open check: the file opens without a repair prompt (validator or LibreOffice round trip).
4. Report: the file, its size, the scan result, rendered previews if the environment can show images, and anything that needs the user's eye in PowerPoint itself (Morph motion and animation timing can only be judged by playing the deck; say so).

Ask the user to review the deck and say what to change. Keep their original deck untouched; save the new one under a new name.
