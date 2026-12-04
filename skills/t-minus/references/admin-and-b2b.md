# Admin, roles and business customers checklist

Part of the t-minus skill. Applies to any app with an admin area or staff roles, and the multi-tenant section applies to apps where companies or teams share one deployment (B2B SaaS). Record each item as Fixed / Already OK / Not applicable (with reason) / Needs human.

## Admin area

- Admin pages and APIs check the role **on the server** for every request; hiding the admin link is not protection.
- No default or shared admin accounts and passwords. Each admin has their own account.
- Two-factor authentication is required for admin and staff accounts.
- *(Growing)* Admin access can be limited further (IP allowlist, SSO, or a separate admin domain).

## Roles

- Roles follow least privilege: support staff can't do what the owner can (refunds, exports, deleting accounts, changing roles).
- Changing someone's role or giving admin rights needs a re-check of the password (step-up, see `security.md`) and is logged.
- Users can't grant themselves a role through any request field (see mass assignment in `security.md`).

## Audit log

- Sensitive actions are recorded: logins to admin, role changes, refunds, data exports, deletions, settings changes, and moderator actions. Each entry says who, what, when and on which record, with before and after values where it matters.
- Normal admins can't edit or delete audit entries, and entries are kept long enough to investigate problems (state the retention in the privacy policy).
- Audit entries don't contain passwords, full card numbers or secret keys.

## "Log in as a user" (impersonation) *(if offered)*

- Only specific roles can use it, every use is logged with a reason, sessions expire quickly, and a visible banner shows it's happening.
- It can't reveal or change the user's password or payment details, and the user can see that support accessed their account where the business allows.

## Business customers sharing one app (multi-tenant)

- Every query that reads or writes customer data is scoped by the organization ID from the **session**, never from a request field or URL alone.
- Tests prove that a member of organization A can't read, change or list organization B's data through any API, file link, export, search or realtime channel.
- Unique rules include the organization (for example a unique project name **per organization**, not globally).
- Background jobs, caches and file storage keep the organization context, so one customer's data never shows up in another's cache or export.
- Invitations expire, can be used once, and only by the invited email address. Removing a member ends their sessions and revokes their API keys.

## API keys for customers *(if offered)*

- Keys are shown once, stored hashed, can be limited in scope, show when they were last used, and can be revoked instantly.
