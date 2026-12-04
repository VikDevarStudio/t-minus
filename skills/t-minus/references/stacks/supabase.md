# Supabase pack

- **Row Level Security on every table** in schemas the API exposes (usually `public`), with policies for each action the app needs. Test as a signed-out visitor and as a second user using the browser key: they must not read or change other people's rows.
- **Views and functions don't bypass RLS:** views that expose user data use `security_invoker`, and `SECURITY DEFINER` functions set a fixed `search_path` and check `auth.uid()` themselves.
- **The secret key stays on the server.** The secret key (`sb_secret_...`) or the legacy `service_role` key never appears in browser code, mobile apps or public environment variables (`NEXT_PUBLIC_`, `VITE_`, `EXPO_PUBLIC_`, `PUBLIC_`). Browsers use only the publishable key (`sb_publishable_...`) or the legacy `anon` key.
- **Move off the legacy keys.** Supabase is replacing the `anon` and `service_role` keys with publishable and secret keys. If the project still uses the legacy keys, plan the switch using Supabase's migration guide, and check its current timeline.
- **Storage:** buckets are private unless files are truly public, and storage policies limit who can read and upload to each path (for example only `auth.uid()`'s own folder).
- **Auth settings:** email confirmation on, the redirect URL allowlist contains only your real domains (no wildcards to other sites), the Site URL is the production URL, and leaked-password protection and rate limits are on where the plan offers them.
- **Realtime:** private channels or RLS stop users from subscribing to other people's changes.
- **Edge Functions** verify the user's token unless they are deliberately public, and validate input like any API.
- **Run the Security Advisor** (and Performance Advisor) in the dashboard and fix or explain each warning.
- **Backups:** check what the project's plan includes (daily backups, point-in-time recovery) and record it; Needs human to confirm.
- **Attack items for the red-team pass:** use the browser key to read another user's rows directly through the REST API; call a function or view that skips RLS; upload into another user's storage path.
