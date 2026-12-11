# Paid Routes: the Cost-Explosion Check
**Phase:** C Unit economics (with `unit-economics.md` and `stacks/ai-apps.md`)
**Applies when:** the app calls a service that charges per use: AI models, SMS or WhatsApp, email, maps, image processing or generation
**Helper:** `node <skill-dir>/scripts/tminus.mjs paid-routes <project-dir>`

Why it matters: one route that anyone can call and that sends an SMS or runs a model is a way for a script to spend the owner's money all night.
This check maps every route that reaches a paid call and what stands between a caller and the bill.

## Steps
1. Run the helper. For each hit, confirm in the code: the route really reaches the paid call, who can call it (anonymous, any signed-in user, a role, admin), the rate limit and what it is keyed on, any per-user or per-recipient cap, input limits (max_tokens, prompt length, body size), and whether the call runs in a loop (one request, many paid calls).
2. Follow the notes for providers no route was traced to (jobs, scripts, other frameworks), and look for paid calls on page view or on every keystroke (`unit-economics.md` section 3). The helper marks GET routes; it does not see a provider key sent to the browser (a route that returns the key is a security finding and an unlimited bill), payment-provider fees, or storage, so check those yourself.
3. A rate limit keyed on a header the caller controls (`X-Forwarded-For` without a trusted proxy setting) counts as no limit. A webhook that triggers paid calls counts as anonymous unless its signature check is mandatory.
4. Burst test on a local copy, never a deployed site:
   - Put the provider in its dev, mock or sandbox mode (the helper says when one exists), or replace the client with a stub that counts calls. Never use a live key for this.
   - Start the app locally, sign in as a normal user where the route needs it, and send 20 identical requests quickly (a small loop with curl or fetch).
   - Count provider calls (stub counter, the app's log, or rows in a message table). Expected: the limit stops most of them (for example 5 of 20 reach the provider); 20 of 20 means no effective limit.
   - Repeat once with a changed `X-Forwarded-For` header on each request and once with a very long input, to check the key and the size limit.
5. Worst-night bill: for each route without an effective limit, estimate what one script could spend in 8 hours: requests per second the server accepts x 28,800 seconds x price per call (from the provider's pricing page, with the date; for AI use max input + max output tokens). A burst test in mock mode has no provider delay, so its rate is too high: use the lower of that rate and what the real provider allows (its published rate limit for a new account, or one call at a time at its typical response time), and give both the low and the high figure. Write the number, the assumptions, and the cap that would bound it.
6. Check the provider side: a spend limit or budget alert is set with each provider (Human-only task if you can't see the dashboard).

## How to prove a fix
Repeat the burst test: the extra requests get 429 (or a clear error) and the stub counts only the allowed calls; a too-long input is rejected before the provider is called. Add a test that sends N+1 requests and expects the last to be refused.

## Report
A **Paid routes** table: route, provider and kind, caller, rate limit, cap, input limit, loop, burst result (calls reaching the provider out of 20), worst-night estimate, fix. Severity: anonymous with no effective limit = HIGH; signed-in with no limit = MEDIUM, or HIGH when anyone can make an account for free without a verified email or phone (then signing in stops no one; same rule as `unit-economics.md`). Link the numbers into the Unit economics table.
