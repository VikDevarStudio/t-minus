# Rights check: licenses, fonts, images
**Phase:** E Legal and compliance
**Applies when:** the app uses any third-party package, font, image, icon, video or copied code (almost every app).
**Helper:** `node <skill-dir>/scripts/tminus.mjs licenses <project-dir>` (add `--list` for every package by license)

Why it matters: using code, fonts or pictures you have no right to use can mean takedowns, app store removal or a forced source release. `legal.md` asks for notices and no conflicting licenses; this file is the inventory behind that line.

## Steps
1. Run the helper. It counts shipped packages by license (installed `node_modules`, else `package-lock.json`, else direct deps as "unknown until installed"; Python from a virtualenv inside the project, else requirements as unknown), and lists fonts, shipped images and media, notices files and files with their own license header. Dev-only packages are counted apart and not flagged.
2. Ask the user one question before judging copyleft: how does the app reach people? Server only, a web bundle in the browser, an app store build, or code sold or handed to customers. GPL matters once code ships to users; AGPL and SSPL matter even for a server app. Weak copyleft (LGPL, MPL) needs changes to that library shared.
3. Open each copyleft or unknown package's repository and LICENSE file. "none recorded" in package.json often means the license is only in a file; the helper reads LICENSE files in node_modules but not every format.
4. If the Python packages live outside the project (a shared virtualenv), the helper can't read them. Run `pip-licenses` or read each package's METADATA in that environment, and mark the rest **Needs human**.
5. Fonts: for each self-hosted font, find the source and license. Google Fonts and Fontsource fonts are SIL OFL or Apache (free). Commercial faces (Proxima Nova, Gotham, Avenir, Circular and similar) need a web or app embedding license; a desktop license does not cover a website.
6. Images, icons, video, audio: ask the user where each came from (own work, AI-generated, free library, bought stock). Files named like shutterstock_123, istock-..., or *-preview are watermarked comps and are not licensed. Files under the upload folder belong to users, not the app (see `ugc.md`).
7. Copied snippets: files with a license header or a Stack Overflow link keep their notice; GPL headers inside a closed app need the user's decision.
8. Write an attributions page draft: a CREDITS or THIRD_PARTY_NOTICES file plus a short "Open-source licenses" page or About screen entry, generated with a tool (license-checker, rollup-plugin-license, pip-licenses) so it stays current. It is required when MIT/BSD/Apache code ships in a browser bundle or app (MIT and BSD keep the copyright notice; Apache-2.0 also passes on NOTICE files).
9. Suggest free replacements for anything with no clear right to use: an MIT/Apache package instead of a GPL one, an OFL font (Inter, Manrope, Plus Jakarta Sans, Figtree), an image from Unsplash or Pexels, icons from Lucide, Heroicons or Tabler.

## Proving a fix
- Re-run the helper: no HIGH items left, the notices file is listed, unknown counts are explained.
- The built app (or its About screen) shows the notices page.
- Each kept image and font has a source and license line in CREDITS.

## In the report
A "Third-party rights" table: item, license or source, where it ships, status (OK / needs notice / needs answer / replace), plus the license counts line from the helper. This is not legal advice: copyleft and paid-asset questions the user can't answer go to **Needs human**.
