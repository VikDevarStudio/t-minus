# Stack packs

Load a pack only when stack detection finds that tool. Each pack adds checks specific to one stack on top of the general checklists; it never replaces them. Provider dashboards, plans and key names change: when a detail matters (a setting's name, a fixed version), confirm it in the provider's current documentation before telling the user.

| Pack | Load when the project uses |
|---|---|
| [supabase.md](supabase.md) | Supabase (database, auth, storage, edge functions) |
| [firebase.md](firebase.md) | Firebase (Firestore, Realtime Database, Storage, Auth, Cloud Functions) |
| [nextjs.md](nextjs.md) | Next.js |
| [stripe.md](stripe.md) | Stripe |
| [hosting.md](hosting.md) | Vercel, Netlify, Railway, Render, Cloudflare Pages/Workers, Fly.io or similar |
| [auth-providers.md](auth-providers.md) | Clerk, Auth0, Auth.js (NextAuth), Firebase Auth, Supabase Auth or another hosted login |
| [ai-apps.md](ai-apps.md) | Calls to an AI model API (OpenAI, Anthropic, Google, open models) |
| [mongodb.md](mongodb.md) | MongoDB or Mongoose |
| [expo-react-native.md](expo-react-native.md) | Expo or React Native |
| [django.md](django.md) | Django or Django REST Framework |
| [rails.md](rails.md) | Ruby on Rails |
| [laravel.md](laravel.md) | Laravel |
| [flutter.md](flutter.md) | Flutter (load `firebase.md` or `supabase.md` too for its backend) |
| [clerk.md](clerk.md) | Clerk (load with `auth-providers.md`) |
| [convex.md](convex.md) | Convex |
| [ai-agents-mcp.md](ai-agents-mcp.md) | The app runs AI agents with tools, or ships an MCP server |
