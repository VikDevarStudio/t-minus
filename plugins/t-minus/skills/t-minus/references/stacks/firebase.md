# Firebase pack

- **No open security rules.** Firestore, Realtime Database and Storage rules never contain `allow read, write: if true`, and no "test mode" rules are left (they often expire on a date and then either break the app or were already widened).
- Rules check `request.auth.uid` against the document's owner field, limit which fields a user can change, and validate data types and sizes.
- **Rules have tests** run with the Firebase Emulator Suite, covering a signed-out user, the owner, and a different user.
- **The web API key is not a secret,** but restrict it in Google Cloud to the APIs and domains the app uses.
- **Service account keys stay on the server:** no Admin SDK JSON key in the repo, the app bundle or client code. Prefer the built-in credentials of Cloud Functions or Cloud Run over key files.
- **App Check** is on for Firestore, Storage and callable functions where possible, to cut abuse from scripts.
- **Cloud Functions:** callable and HTTP functions check `context.auth` (or the verified token) and validate input; scheduled functions can't be triggered by the public.
- **Auth:** the authorized-domains list contains only your domains, email enumeration protection is on, and email verification is required before sensitive actions.
- **Budget alerts** are set in Google Cloud billing, since reads from a bad query or abuse are billed.
- **Attack items for the red-team pass:** read or write another user's document directly with the client SDK; list a whole collection; upload to another user's storage path.
