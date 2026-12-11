# Unit economics: does each user cost more than they pay?

Part of the t-minus skill. Runs in **full** and **advanced** modes (phase C, with `operations.md`).

AI-built apps often call paid services on every click (AI models, SMS, email, image processing, maps, database reads billed per request) and price their plans by gut feeling. A free tier with no limit on an AI feature can cost more than the whole business earns. This pass compares what each plan brings in with what its users cost to run.

## 1. Map the paid calls

For each route or job, list every call that costs money per use: AI model calls (which model, rough tokens in and out from the prompt and the expected answer length), SMS and WhatsApp messages, emails, image or video processing, maps and geocoding, search, storage and bandwidth for uploads, and paid database operations. Note what triggers it (a click, a page view, a background job) and whether a user can repeat it at will.

Look up current list prices on the providers' official pricing pages at run time and write the date next to each price. Never guess a price from memory. If the provider has no price for the user's country, or you can't read the page, mark the line **Unverified** and still give a range: the provider's published price for the nearest region, labelled as such, so the biggest line isn't left blank. If the page contradicts itself (two languages, two numbers), use the higher number and say so. Note whether prices include tax (VAT/PPN), and flag a priced model or API version that the provider marks deprecated or scheduled for retirement. When the nearest-region price stands in, add the surcharges that region publishes for this case (international cards, currency conversion) and say that the provider may not serve the country at all. When prices and the app use different currencies, look up the exchange rate at run time from a named source and write its date next to it. Other taxes on the sale itself (for example a regional restaurant tax) belong to the price the customer pays, not to the app's costs: note them, and say if the app shows prices without them.

## 2. Model three users per plan (or per order)

Work out how the app makes money first:

- **Subscription:** from the pricing page or the plan limits in the code, take each plan's price.
- **Marketplace or commission** (the app takes a fee on orders, bookings or rent between two other parties): model one small, one typical and one large order instead of plans. Money passes through the app, so count the **payment fee on the whole amount charged** (including deposits and money that is paid out again) against **only the part the app keeps**; a short, cheap booking paid by card can lose money on every order. Count payouts and refunds as money out. If the app keeps **nothing** (no commission, fee, subscription or ads anywhere in the code, pages or terms), say so as a HIGH business finding (every order loses the payment fee and any rewards), and give the **break-even take rate** for each order size (the fee the app would need to cover its costs) instead of a margin, so the owner can choose a fee.
- **One-off sales or free with ads:** model per sale or per thousand visits.

For a subscription, For each plan, estimate the monthly running cost of a **light**, **normal** and **heavy** user (state the assumptions: actions per day, message lengths). Add the payment provider's fee on paid plans.

## 3. Find the money leaks

- A plan whose normal or heavy user costs more than it pays.
- A paid call with **no per-user limit** on a free or trial plan (the "free-tier abuse path"): one script can run up the bill. Cross-check with rate limits in `security.md`.
- Paid calls triggered on page view or on every keystroke, retries that repeat a paid call (including a payment webhook that is processed again when the provider retries it), missing caching of identical AI requests.
- **Money in that can leak out** (often the biggest leak in marketplaces): a price, total or fee the browser sends and the server trusts; a webhook accepted without its signature, or replayed, that marks an order paid or pays a seller twice; a payout or refund that can run twice (double click, retry, race); signup bonuses or points that turn into free goods with no check. Cross-check with `security.md` 2.6 and prove each one on the local copy.
- A plan limit shown on the pricing page but not enforced on the server (also a Broken promise in `promises.md`).
- No spend cap or billing alert set with each provider (Human-only tasks).

## 4. Record

Add a **Unit economics** table to the report: plan (or order size), price, light / normal / heavy cost, margin, and the leaks found. Severity: a leak anyone can trigger to take money or goods (client-set price, unsigned or replayed payment webhook, double payout) is a security Blocker; a plan or order size that loses money at normal use is HIGH; a free-tier abuse path is HIGH if one person can run up a bill and MEDIUM if a limit caps it (signed-in counts as no barrier when anyone can make an account for free without a verified email or phone; `extras/paid-routes.md` uses the same rule); a missing spend cap or a deprecated model is LOW. Money-losing plans and unlimited free paid calls are business findings: propose a limit, a price or a cache, and let the owner decide (How to work, rule 6). Code fixes such as caching or a missing server-side limit you can make directly, except in review mode, where every fix stays a suggestion.
