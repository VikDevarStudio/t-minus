# Dormant Features: Code That Is Off, Hidden or Unlinked
**Phase:** B Security (store review items also feed D Store submission)
**Applies when:** the app has feature switches, debug modes, hidden screens, remote config, or a front-end router
**Helper:** `node <skill-dir>/scripts/tminus.mjs dormant <project-dir>`

## Why it matters
Features that are "off" still ship. A hidden screen can be opened by URL, a debug switch can be turned on from the browser, and a request parameter like `?role=admin` may still change who you are. Store reviewers also reject apps with hidden or dormant features that change after review.
This check covers what `ghost-routes` does not: `ghost-routes` lists server routes that no screen calls; `dormant` adds client screens nobody links to, feature switches set to off, request switches (query, cookie or header values that change role or identity), debug modes enabled from the browser, remote config services, easter eggs, commented-out features and admin links hidden with CSS.

## Manual steps
1. HIGH request switches first: on a local copy, sign in as a normal user and add the parameter or header. If the role or user changes, it is a critical access bug.
2. Open each unlinked screen by URL as a signed-out user and as a normal user. It must refuse or show nothing private.
3. For each off switch, read what the feature does and whether its server routes are protected even while the switch is off.
4. For mobile apps with remote config, list what can be turned on after review; anything that changes what the app does needs to be in the review notes. Apple's App Review Guidelines (2.3.1, hidden or undocumented features) cover this; check the current text before relying on it.

## Proving a fix
The parameter or header no longer changes anything (show the request and the unchanged answer), dead screens and switches are removed or protected on the server, and the helper no longer reports them.

## In the report
One finding per real risk with the proof request. Group harmless off switches into one line with a count.
