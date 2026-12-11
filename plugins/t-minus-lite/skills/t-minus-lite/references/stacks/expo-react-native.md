# Expo and React Native pack

- **The app bundle holds no secrets.** Anything in the app can be extracted from the downloaded binary, including `EXPO_PUBLIC_` variables. Secret calls go through your backend.
- **Tokens are stored securely:** session and refresh tokens use the secure storage of each platform (Keychain on iOS, Keystore on Android; for example `expo-secure-store`), not `AsyncStorage`.
- **Deep links are validated.** Links into the app check their parameters, only perform sensitive actions after the user confirms them, and use verified universal links or app links for login callbacks.
- **Over-the-air updates** (for example EAS Update) are used only for JavaScript fixes that match the installed native runtime, are published to the right channel, and don't add features that would need store review (see `app-store.md`).
- **Permissions are asked in context,** with a clear reason, and the app still works when a permission is refused.
- **Old app versions:** the backend keeps supporting versions still in use, or the app can show a "please update" screen (see `app-store.md`).
- **Release builds** have debugging off, logs scrubbed of personal data, and crash reporting on.
- **Attack items for the red-team pass:** extract the bundle and search for keys; open a crafted deep link that triggers an action; reuse a token copied from one device on another after logout.
