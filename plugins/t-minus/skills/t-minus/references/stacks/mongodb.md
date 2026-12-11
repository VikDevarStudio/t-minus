# MongoDB pack

- **No operator injection.** Request values are validated for type before reaching a query, so a JSON body like `{"password": {"$ne": null}}` can't change the query. Use schema validation (for example Zod or Mongoose schemas with strict types) or strip keys starting with `$`.
- **No user input in `$where`, `$function` or `$accumulator`,** which run JavaScript on the server.
- **Network access:** the database (for example Atlas) does not allow connections from everywhere (`0.0.0.0/0`) unless there is no alternative, and then only with strong, unique credentials. Prefer the host's private networking or an IP allowlist.
- **Database users have least privilege:** the app's user can read and write only its own database, not administer the cluster.
- **Connection strings live in environment variables,** use TLS, and never appear in client code or logs.
- **Unique indexes** back every rule that must be unique (email, username, idempotency key), and indexes cover common queries.
- **Mongoose:** strict schemas, password and secret fields marked `select: false`, and responses built from explicit fields rather than whole documents.
- **Backups** are on and a restore has been tried (Needs human to confirm the plan's backup settings).
- **Attack items for the red-team pass:** log in with `{"$ne": null}` as the password; send `$` operators in search and filter fields; request another user's document by ID.
