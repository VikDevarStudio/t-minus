# Site-builder pack

Part of the t-minus skill. Read this when the site runs on Shopify, WordPress, Webflow or Wix. Test on a development store, staging site or local copy (WordPress can run locally); never on the live store. Plan and setting names change: check current docs, and mark dashboard-only changes as Needs human.

## Every builder

- **Staff accounts.** Test: list staff accounts and their roles from the dashboard (the owner may need to share it). Proof: each person has their own account with two-factor, and roles are as narrow as their job (Needs human to confirm in the dashboard).
- **Installed apps and plugins.** Test: list them with the permissions or scopes each has, its last update and its author. Proof: unused ones removed, abandoned ones replaced, broad scopes justified.
- **Custom code.** Test: search theme files, custom code embeds and scripts for API keys. Proof: none; only public keys in the browser.
- **Forms.** Test: submit each form many times quickly. Proof: spam protection and a rate limit.
- **Legal, consent and accessibility** of the theme. Test and proof: run `../legal.md`, `../accessibility-and-design.md` and `../public-pages-seo.md` as usual.

## Shopify

- **Discounts.** Test: combine codes and automatic discounts on a development store. Proof: combinations match what the owner intends (`../abuse.md` 1).
- **Custom apps** verify webhook signatures and app proxy signatures. Test: send an unsigned request locally. Proof: refused.

## WordPress

- **Core, themes and plugins up to date** and from trusted sources. Test: list versions against known advisories. Proof: no version with a known advisory, and auto-updates on where the owner agrees.
- **Logins guarded.** Test: on the local copy, try many wrong passwords and check the XML-RPC endpoint. Proof: rate limited, XML-RPC off if unused, two-factor for admins.
- **No user listing.** Test: the author archive and the REST users endpoint while logged out. Proof: no usernames listed.
- **Nothing exposed.** Test: fetch debug logs, backups and config copies by their usual paths on the local copy. Proof: not served; file editing in the admin is turned off.

## Webflow and Wix

- **Password-protected pages and member content** aren't readable through the CMS API, search or sitemap. Test: fetch them logged out. Proof: refused.
- **Backend code** (Wix Velo, Webflow custom code calling APIs) keeps secrets in the platform's secret store and checks permissions on each backend function. Test: call each function as a logged-out visitor. Proof: refused unless meant to be public.
