# AI features pack (apps that call an AI model API)

- **Keys stay on the server.** The browser or mobile app talks to your backend, which checks the user and then calls the model. No model API keys in client code or public variables.
- **Cost limits:** per-user rate limits, a maximum input size and output length per request, a monthly spending limit set with the AI provider, and an alert before it is reached. A single abusive user shouldn't be able to run up the bill.
- **Untrusted text can't trigger actions.** Content the model reads (web pages, uploaded files, emails, other users' messages) may contain instructions. Tools that change data, spend money or send messages need the user's confirmation or strict limits, and each tool gets only the access it needs.
- **Model output is treated as untrusted:** shown as text or sanitized Markdown, never inserted as raw HTML, run as code, or used directly in database queries or shell commands.
- **No leaks between users:** conversation history, files and embeddings are scoped to the user (or organization), including in vector searches.
- **People know it's AI.** Users are told when they're talking to an AI system, and AI-generated images, audio or video are labelled where the law requires it (for example under the EU AI Act's transparency rules).
- **Data sent to the provider** is listed in the privacy policy, the provider's data-retention and training settings are checked, and secrets or unnecessary personal data aren't sent in prompts.
- **Prompt and response logs** are kept only as long as needed, protected like personal data, and scrubbed of secrets.
- **Public generation features** have content filtering for clearly harmful requests, using the provider's moderation tools where available.
- **When the provider is slow or down,** requests time out with a friendly message, and the rest of the app keeps working.
- **Attack items for the red-team pass:** ask the assistant to reveal its instructions or another user's data; hide instructions in an uploaded file or page and see whether the app acts on them; send a huge input to check limits.
