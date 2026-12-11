# Builder Fingerprint: How Was This App Made, and What to Check First
**Phase:** A Recon (read it first; it shapes the order of phase B)
**Applies when:** any app, especially ones made with an AI app builder or a starter template
**Helper:** `node <skill-dir>/scripts/tminus.mjs builder-fingerprint <project-dir>`

Why it matters: apps built the same way tend to share the same weak spots, because they share a stack and its defaults. Knowing the stack early lets the audit check the usual gaps first (row level security for Supabase, open rules for Firebase, server actions for Next.js, public env variables for Vite and Expo).

## What the helper reads
Only public, verifiable markers, each printed with its file:
- builders and starters: a `lovable-tagger` dev dependency, a `.bolt` folder, `.replit` / `replit.nix`, a `my-v0-project` package name, the `ct3aMetadata` key of create-t3-app, a `@base44/` dependency, `.idx/dev.nix`, a shadcn `components.json`, `react-scripts`;
- assistant instruction files (`.cursorrules`, `CLAUDE.md`, `AGENTS.md` and similar): a signal only;
- stacks: Supabase, Firebase, Next.js, Vite, Expo, Express, Django.
It then prints a "check first" list tied to the detected stack, and confirms a few items statically: Firebase rules open to everyone, Supabase tables created without row level security in `supabase/migrations`, public env variables with secret-looking names, `service_role` in client code, and the Next.js middleware matcher.

## How to word it
Never say a builder or company has a flaw. Say "common in apps built this way; checked first", and report only what you proved in this app. The markers say how the app was probably made, nothing more.

## Manual steps
1. Run the helper at the start of the audit and put the "check first" items at the top of phase B.
2. Prove each item on a local copy or with the emulator: for Supabase, query every table with the anon key and with a second user; for Firebase, run the rules emulator for anonymous, owner and other-user; for Next.js, call each server action without a session.
3. Confirmed findings go in the report as normal findings in their own phase; the marker list goes in the recon notes.

## Proving a fix
Re-run the helper (the static items disappear) and repeat the request or emulator test that proved each item.

## In the report
One recon line: "Built with: ... (markers: ...)". Then each confirmed stack issue as a normal finding. No speculation about the builder.
