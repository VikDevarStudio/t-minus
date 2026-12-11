# Indonesia pack: UU PDP, local payment gateways, WhatsApp
**Phase:** B Security (the legal items also feed D Legal)
**Applies when:** the app serves people in Indonesia, or uses Midtrans, Xendit, DOKU, QRIS, WhatsApp messaging, Rupiah prices or KTP/NIK data
**Helper:** `node <skill-dir>/scripts/tminus.mjs id-pack <project-dir>`

Why it matters: a forged payment notification turns into free goods and real payouts, and a leaked KTP photo cannot be changed like a password. UU PDP fines and breach duties apply to small apps too.

The legal part below is a **draft for review by a qualified person**, not legal advice. Sources: UU PDP and UU 8/1999 at peraturan.bpk.go.id (search the law number), gateway docs at docs.midtrans.com, docs.xendit.co, developers.doku.com, WhatsApp at developers.facebook.com/docs/whatsapp. Article numbers marked "check" were not re-read for this file: check the current text before quoting them.

## Manual steps
1. **Run the helper**, open every hit and mark it confirmed or not. Its output is a lead list.
2. **Midtrans notification** (docs.midtrans.com, "HTTP(S) Notification / Webhooks" and "Get Transaction Status"):
   - `signature_key` = SHA512(order_id + status_code + gross_amount + ServerKey), checked on every request, rejected when missing, compared in constant time.
   - Re-check the status with the Get Status API (`GET /v2/{order_id}/status`, server key) before fulfilling. Never fulfil from the redirect/finish URL.
   - Map every `transaction_status`: `settlement` = paid; `capture` = paid only with `fraud_status` accept; `pending` = waiting (never paid); `deny`, `cancel`, `expire` = failed, release stock; `refund`/`partial_refund` = take access back.
   - Idempotent: a retry or replay of the same notification must not fulfil or pay out twice.
   - Sandbox (`api.sandbox.midtrans.com`, `app.sandbox.midtrans.com`, keys starting `SB-Mid-`) vs production (`api.midtrans.com`, `app.midtrans.com`) picked by an environment flag; no key has a default value in code.
3. **Xendit**: every callback checks the `x-callback-token` header against the dashboard token (constant time). **DOKU**: rebuild the `Signature` header (HMAC-SHA256 over Client-Id, Request-Id, Request-Timestamp, Request-Target and the body digest) and compare. **QRIS**: dynamic QR codes get an expiry, and an expired or paid QR is not accepted again (check the gateway's default expiry).
4. **Prove it on the running app** (your own local copy only): POST a notification with no signature and one with a wrong signature for an unpaid order. Read the order, payout and message tables before and after (read-only). Any change is CRITICAL. Replay a valid one and check nothing doubles.
5. **Amounts**: Rupiah as integers end to end (IDR has no decimals; Midtrans `gross_amount` must equal the sum of item lines). The amount comes from the server, never from the request.
6. **WhatsApp Cloud API** (developers.facebook.com, "Webhooks" and "Message templates"):
   - GET handshake: answer `hub.challenge` only when `hub.verify_token` matches.
   - Every POST: HMAC-SHA256 of the raw body with the app secret equals `X-Hub-Signature-256` (constant time).
   - OTP sends limited per phone number and per IP, with resend cool-down; the OTP is never logged or returned by the API.
   - Business-started messages outside the 24-hour customer window use approved templates; marketing needs opt-in and an easy opt-out.
   - Phone numbers of other users are never shown in public pages or API answers (use `wa.me` links to a business number, or masked numbers).
   - Third-party WhatsApp gateways (unofficial APIs) can get the number banned: note it as a risk.
7. **UU PDP** (Law 27 of 2022, fully in force since 17 October 2024):
   - Lawful basis for each purpose; where it is consent, it is explicit, recorded (who, what, when, version) and as easy to withdraw (check Art. 20-22).
   - Data subject rights work in the product: access, correction, deletion, withdraw consent (check Art. 5-13). Deleting an account really removes or anonymises personal data, not just a flag.
   - Breach: written notice to the data subjects and the authority within 3 x 24 hours (Art. 46, verified as of 2026-12), so there is a contact list and a drafted notice.
   - DPO needed for large-scale or systematic monitoring or large-scale specific data (check Art. 53).
   - Cross-border transfer (servers outside Indonesia): adequate protection in the destination, binding safeguards, or consent (check Art. 56); the privacy policy says where data is stored.
   - Specific personal data (health, biometric, genetic, criminal record, children's data, personal financial data; check Art. 4) gets stricter handling. Treat NIK and KTP photos as high-risk too: a KTP shows face, religion and address, and NIK is protected population data. Collect only if needed, private storage, access checks, masking, a deletion schedule.
   - Children's data needs parent or guardian consent (check Art. 25).
8. **PSE registration**: private electronic system operators serving Indonesia register with Komdigi (Permenkominfo 5/2020, through OSS). Check the current portal on the official komdigi.go.id site and note registration as a human task.
9. **Consumer protection (UU 8/1999, check the current text)**: clear final prices in Rupiah including fees before payment, a written refund and cancellation policy, and refunds that the app can actually issue.

## Proving a fix
Re-send the forged notifications: both get 4xx and the tables do not change. A valid replay does not add a second payout. An anonymous request for a KTP file URL gets 403/404. Add these as proof tests.

## In the report
Per item: Fixed / Already OK / Not applicable / Needs human. Include the forged-notification result (request, response, table before/after), KTP exposure result, and list PSE registration, DPO decision and legal review as human tasks.
