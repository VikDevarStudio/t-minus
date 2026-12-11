# Hosted login pack (Clerk, Auth0, Auth.js, Firebase Auth, Supabase Auth and similar)

- **The server verifies sessions with the provider's SDK** (signature, expiry, issuer and audience), instead of only decoding a token or trusting a user ID sent by the browser.
- **Callback and redirect URLs** are an exact list of your own domains, with no wildcards that would let a login redirect to another site.
- **Roles come from data the user can't edit.** For example, in Clerk keep roles in `publicMetadata` or `privateMetadata` (set by the server), never in `unsafeMetadata`, which the browser can change.
- **Account linking is safe:** accounts are linked by email only when the provider has verified that email. Otherwise someone can sign up with an unverified address and take over an existing account.
- **Provider webhooks** (user created, user deleted) are signature-verified before the app acts on them, for example the Svix signature on Clerk webhooks.
- **Development and production instances are separate:** production uses production keys and its own instance or tenant.
- **Auth.js:** `AUTH_SECRET` is set to a strong random value in production, and the session callback keeps the provider's OAuth details on the server unless a page truly needs them.
- **Sessions:** lifetime and inactivity timeout are set deliberately, sign-out ends the session on the server, and two-factor authentication is available (required for admins).
- **Attack items for the red-team pass:** send another user's ID in a request instead of a session; change a role through a client-editable profile field; finish a login flow that redirects to a foreign domain.
