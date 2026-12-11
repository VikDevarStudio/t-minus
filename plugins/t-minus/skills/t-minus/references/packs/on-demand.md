# On-demand packs: a specialist pack for this app's domain

Part of the t-minus skill. Read this during scouting (phase A) when the app's domain has risks no existing pack covers: a pharmacy, a gym, dating, a job board, crowdfunding, property rental, a clinic, a game with real prizes.

- **Name the domain.** From the PRD, README, routes and data model, write the domain in one line and list the packs in `README.md` that already fit. Proof: the line and the list are in the report.
- **Generate the pack.** Write 8 to 15 risks specific to that domain (money, safety, people, legal, object lifecycle), each as a **runnable test** against the local copy: the role, the request or steps, and the expected refusal. Use the bullet format of the other packs. Laws are named generally with "check the current text". Proof: each test was run and has a status from `../proof.md`.
- **Mark it as generated.** Findings from a generated pack say so, and one-off findings get a second look like any other (`../proof.md` 3).
- **Keep the useful ones.** Save a pack that found something or will help again as `.t-minus/packs/<domain>.md`, with the date and commit, and no secrets or personal data. Later runs check `.t-minus/packs/` first and reuse it.
- **Offer it back.** If a generated pack is general enough, suggest the owner shares it with the project upstream; never send it anywhere yourself.
