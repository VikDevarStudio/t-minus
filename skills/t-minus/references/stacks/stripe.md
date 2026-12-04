# Stripe pack

- **Prices come from the server.** Create Checkout Sessions or PaymentIntents from Price IDs or amounts calculated on the server, never from an amount sent by the browser.
- **Fulfil on the webhook, not the success page.** Mark orders paid, grant access or ship only after a verified webhook event (`checkout.session.completed`, `payment_intent.succeeded`, `invoice.paid`). Anyone can visit the success URL.
- **Verify every webhook signature** with the endpoint's signing secret and the raw request body, and reject old timestamps.
- **Handle each event once:** Stripe retries webhooks, so store processed event IDs and make fulfilment idempotent. Respond quickly with 2xx and do slow work afterwards.
- **Use idempotency keys** when creating payments, refunds and subscriptions from your server, so a retry doesn't charge twice.
- **Keys:** the secret key stays on the server; consider a restricted key with only the permissions the app uses. Test-mode and live-mode keys are never mixed, and live keys are never in the repo.
- **Subscriptions:** access follows the webhook state (`customer.subscription.updated`, `customer.subscription.deleted`, `invoice.payment_failed`), so a cancelled or failed subscription actually loses access. Customers can cancel and update their card, for example through the Customer Portal.
- **Extra authentication (3D Secure):** payments that need it (`requires_action`) complete in the UI instead of failing silently.
- **Refunds and disputes** are handled end to end: the app updates order status on `charge.refunded` and the owner hears about `charge.dispute.created`.
- **Card-testing protection:** public payment forms are rate limited and use bot protection, and Radar rules are reviewed.
- **Taxes** are calculated (Stripe Tax or another method) and shown before paying where required.
- **Attack items for the red-team pass:** change the amount or Price ID in the request; open the success URL without paying; replay a captured webhook; send a webhook with a bad signature.
