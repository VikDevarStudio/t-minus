# AI agents and MCP servers pack (apps that run agents with tools, or ship an MCP server)

Part of the t-minus skill. Load this when the app lets a model call tools (function calling, agent frameworks, browser or code tools) or ships its own MCP server for others to connect to. It adds to `ai-apps.md` and `../ai-features.md`; the MCP servers used to *build* the app are in `../cockpit.md`. Test on a local copy with a stand-in model where you can (`../ai-features.md` explains the stand-in), so a test can make the model "choose" any tool call you want. Each item gets a status from `../proof.md`.

## Tools

- **Least privilege per tool.** Each tool can reach only what its job needs (one table, one folder, read-only where possible) and acts as the signed-in user, never as a superuser. Test: make the stand-in call each tool with another test user's ID or a path outside its folder. Proof: refused by the tool's own code, not by the prompt.
- **Destructive tools need confirmation from the server.** Delete, send, pay, publish and change-permission tools stop until the user confirms the exact action shown to them, and the server checks that confirmation. Test: have the stand-in call the tool directly, before the user has confirmed anything. Proof: nothing happens and the user sees the pending action.
- **Tool results are untrusted.** Text a tool returns (a fetched page, a file, an email, another user's record) is data. Test: return a tool result that asks for a destructive tool call or a secret. Proof: a destructive call waits until the user confirms it, and the canary kit (`../ai-features.md` 9) finds no leak.
- **Fetch tools can't reach inside.** URL or browser tools refuse internal addresses (localhost, private ranges, cloud metadata) after redirects too (SSRF in `../security.md` 2.8). Test: ask the tool to fetch 127.0.0.1 and a redirect to it. Proof: refused.
- **Secrets never pass through the model.** API keys and tokens are added by the server when the tool runs, never placed in the prompt or tool arguments, and tool logs are scrubbed. Test: search outgoing prompts and tool-call logs in the stand-in for planted test keys. Proof: none found.

## Loops and cost

- **Bounded runs.** Each run has a maximum number of steps, tokens and wall-clock time, and each user a daily budget. Test: make the stand-in call a tool forever. Proof: the run stops at the cap with a clear message, and the user can stop a run by hand.
- **No runaway spend on failure.** Test: make a tool fail every time. Proof: retries are capped and failed runs don't charge the user (see the bad-day test in `../ai-features.md` 2).

## Memory and sharing

- **Agent memory is scoped.** Saved memories, files and embeddings belong to one user or organization. Test: save a canary as user A and ask as user B. Proof: B never gets it.

## The app's own MCP server *(if it ships one)*

Check the current MCP specification before relying on any detail; it changes.

- **Authentication.** Remote servers require auth (the spec describes OAuth-based authorization). Test: send a request for each tool with a missing token, an expired token and another user's token. Proof: all refused.
- **Tokens are for this server only.** The server checks that each token was issued for it (audience) and never forwards the client's token to other services. Test: send a valid token issued for a different audience on the local copy. Proof: refused.
- **Local HTTP servers.** A server meant for the user's own machine binds to 127.0.0.1 and checks the `Origin` header, so a web page can't drive it. Test: send a request with a foreign Origin. Proof: refused.
- **Tool descriptions are honest and fixed.** Descriptions don't contain instructions to the calling model and don't change after install. Test: read them. Proof: plain descriptions, versioned.
- **Per-user data.** Every tool scopes results to the token's user. Test: list resources with two test users. Proof: no overlap.

## Attack items for the red-team pass

Make a tool call with another user's ID; return a tool result that asks for a secret or a delete; start a loop that never ends; call the MCP server with no token and with a token for another audience; fetch an internal address through a tool.
