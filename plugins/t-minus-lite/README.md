# t-minus lite

**This is the lite edition of t-minus.** It ships checklists only: the skill, its reference pages, slash commands and four helper agents, with no scripts. The scripted coverage gate, the extra checks, the score, the clock preload, the replay tool and the other script tools are only in the full version: https://github.com/VikDevarStudio/t-minus

## What it does

t-minus lite is a pre-launch audit for web and mobile apps, especially ones built with AI coding tools. Claude reads the project, writes down what it finds, fixes what is unsafe on a separate branch, and ends with a `LAUNCH_AUDIT_REPORT.md` and a Go / No-Go verdict. It covers security, abuse, legal and privacy, reliability and edge cases, UX and user flows, accessibility and design, public pages and SEO, app store rules, operations, and stack packs for common tools such as Supabase, Firebase, Next.js and Stripe.

Every step that the full version runs as a script is done by careful reading and searching in lite, and the report marks it "by hand (lite)". Lite never claims a scripted result such as a passed gate or a score.

## Commands

`/t-minus-lite:full` (the default audit), `quick`, `audit`, `ux`, `advanced`, `store`, `review` (read-only), `verify`, `fix`, `diff`, `redteam`, `live`, `promises`, `timetravel`, `cockpit`, `ask`, `launch` and `retro`. You can also ask in words, for example "run t-minus lite in quick mode".

The plan, incident, manual, slides, triage, acquire, judge, second-opinion, internal, resume and rehearse modes are in the full version only.

## What it reads, runs and sends

- It reads the project you open it in, and runs the project's own build, tests and app on your computer.
- Before changing code it asks you to commit, works on a new branch, and asks before anything destructive. Product and business decisions come to you as choices.
- Attack tests and read-only modes run against a local copy of your app, never production.
- Live mode makes plain page loads and DNS lookups, only to sites you confirm you run.
- It installs nothing without your yes, and it ships no hooks, MCP servers or scripts.

## Install

Install it from the Claude plugin directory, or straight from the t-minus repository:

```
/plugin install t-minus-lite --marketplace VikDevarStudio/t-minus
```

To get the full version instead, follow the install steps in the main t-minus README on GitHub.

## License

MIT. See `LICENSE`.
