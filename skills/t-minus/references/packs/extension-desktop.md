# Browser extension and desktop app pack

Part of the t-minus skill. Read this when the project is a Chrome (or Chromium) extension, an Electron app or a Tauri app. Test on a local build with a local test page that plays the attacker. Platform rules change: check current docs for setting names.

## Chrome extensions

- **Minimal permissions.** Test: read the manifest. Proof: host permissions are as narrow as the feature allows (broad "all sites" access has a written reason), and optional permissions are asked at use.
- **No remote code.** Test: search the package for script tags or loaders pointing at remote URLs and for `eval` or `new Function`. Proof: all code ships in the package (Manifest V3 forbids remotely hosted code); no `eval` of fetched text.
- **Messages from pages are checked.** Test: from a local test page, try each of the extension's message channels (window messages and any externally connectable channel). Proof: messages from origins that aren't allowed are refused, and no message can trigger a privileged action alone.
- **Content scripts don't inject raw HTML** from pages or servers into other pages. Test: feed a test page text containing markup. Proof: shown as text.
- **No secrets in the package.** Test: unpack the build and search for keys. Proof: none; server keys stay on a server.
- **Store disclosures** match the data the extension handles. Test: compare the data map (`../legal.md` 4.2b) with the listing's privacy answers. Proof: they match (Chrome Web Store user data policy; Needs human to fill the form).

## Electron

- **Renderer locked down.** Test: read the BrowserWindow options. Proof: `contextIsolation` true, `nodeIntegration` false, `sandbox` true, `webSecurity` left on.
- **Narrow preload API.** Test: from a local attacker page loaded in the app, try to reach Node or the file system. Proof: only the few functions exposed through `contextBridge` exist, and each validates its input.
- **IPC checks the sender.** Test: send IPC from a frame that isn't the app's own. Proof: refused.
- **Links and navigation.** Test: click a link to another site and to a `file:` URL. Proof: navigation and new windows are blocked; `shell.openExternal` opens only http and https from an allowlist.
- **Signed updates and builds.** Test: read the updater config and the build scripts. Proof: updates come over HTTPS with signature checks; builds are code-signed (and notarized on macOS; Needs human for certificates); Electron is on a supported version.

## Tauri

- **Narrow capabilities.** Test: read the capabilities and permissions config. Proof: only the commands, paths and shell programs the app needs.
- **Commands validate input.** Test: call each command from a local attacker page with bad paths and arguments. Proof: refused.
- **CSP set and updater signed.** Test: read the security and updater config, and load a local page that tries an inline script. Proof: a content security policy is configured and the updater checks signatures.
