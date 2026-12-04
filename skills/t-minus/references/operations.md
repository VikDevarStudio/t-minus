# Production readiness and operations checklist

Part of the t-minus skill. Work through every item that fits the app's size; record each in the report as Fixed / Already OK / Not applicable (with reason) / Needs human / Later (when the app grows).

## 0. Right-size first

Before checking anything here, estimate the app's **scale tier** from the code, hosting and the user's description, and write it in the report:

| Tier | Typical app | What to check |
|---|---|---|
| **Demo / small launch** | class project, side project, internal tool, early MVP, up to a few thousand users | Sections 1 to 8, kept simple |
| **Growing** | real customers, payments, steady traffic, a small team | Everything in 1 to 8, plus the "Growing" items |
| **Large / critical** | high traffic, many services, strict uptime promises | Also section 9 |

Rules:
- **Do not add new infrastructure to a small app** (Kubernetes, message brokers, service mesh, sharding, multi-region, API gateways) just because it is "best practice". That is overengineering and makes the app harder to run. List it under "Later" in the report with the signal that would make it worth doing (for example "when one server is no longer enough").
- Adding infrastructure or changing the hosting setup is a **product decision**: propose it, do not do it.
- Fix code-level problems (missing timeouts, unsafe retries, race conditions, missing indexes) directly, like any other bug.

---

## 1. Resilience in code (every app)

- **Timeouts** on every outbound call (database, third-party APIs, payment, email, AI). No request can hang forever.
- **Retries** only for operations that are safe to repeat (idempotent), with **exponential backoff and jitter** and a maximum number of attempts. Never retry a payment or an order creation without an idempotency key.
- **Circuit breaker or fallback** for third-party services that fail often: stop calling a failing service for a short time and show a clear message or cached data instead of piling up slow requests. *(Growing)*
- **Webhooks** are verified, **de-duplicated by event ID** (providers resend events), answered quickly, and processed in the background if the work is slow.
- **Race conditions:** counters, stock, seats, balances, vouchers and "one per user" rules use atomic updates, unique constraints or transactions, never "read, check, then write" in app code.
- **Concurrent edits:** where two people can edit the same record, use optimistic locking (a version column, reject stale saves with a clear message) or a row lock for short critical sections. Pessimistic locks stay short and are taken in a consistent order to avoid **deadlocks**.
- **Graceful degradation** when a dependency is down (see `polish-and-flows.md`).

## 2. Database

- **Indexes** on columns used in frequent filters, joins, sorting and foreign keys. Check slow queries with the database's query plan or advisor.
- **Query optimization:** no N+1 queries, select only needed columns, paginate long lists.
- **Connection pooling:** serverless and edge functions use the provider's pooler or a pooling URL, so traffic spikes do not exhaust database connections.
- **Migrations** live in version control, are reviewed, run the same way in every environment, and are written so the previous app version still works while they roll out (add first, remove later). No manual schema edits in production.
- **Data integrity in the database itself**, not only in app code: `NOT NULL` where a value is required, foreign keys between related tables, unique constraints for things that must be unique (emails, usernames, one order per checkout), and check constraints for valid ranges. Deleting a record never leaves broken references behind.
- **Backups** are on, and **a restore has been tested** at least once.
- *(Growing)* Read replicas for heavy read traffic; schema versioning for data shared between services.

## 3. Caching and content delivery

- Static assets are served through a **CDN** with long cache times and hashed file names, so new deploys are picked up immediately.
- Correct `Cache-Control` headers: **private, per-user responses are never cached publicly** (a shared cache serving one user's page to another is a data leak).
- Any app-level or edge cache has a clear **invalidation** rule (what clears it, and how stale data may be).
- Build caching in CI where the platform supports it, to keep deploys fast.

## 4. Background work and scheduled jobs

- Slow work (sending emails, image processing, exports, AI calls) runs outside the user's request: a background job, queue or the platform's job feature.
- Jobs retry with backoff, and failed jobs land somewhere visible (a failed-jobs list or **dead-letter queue**) instead of disappearing.
- **Cron jobs** are idempotent, cannot overlap with themselves, state their time zone, and alert someone when they fail.
- *(Growing)* Message queues, pub/sub or event-driven flows between services, with **backpressure** so a slow consumer does not get overwhelmed.

## 5. Realtime

- The realtime method fits the need: WebSockets for two-way, server-sent events for server-to-client updates, polling as a fallback. Long polling only where the others are not available.
- Security and stability rules are in `security.md` (Realtime and WebSockets).

## 6. Deploy and release

- **CI** runs build, typecheck, lint and tests on every push, and blocks deploys that fail. **CD** deploys from the main branch automatically or with one step.
- **Setup and handover:** a `.env.example` listing every environment variable with placeholder values (never real secrets), and a README that explains how to install, configure and run the app locally and how it is deployed. Someone new can get it running from the README alone.
- Builds are reproducible: lockfile committed, runtime version pinned, and a `Dockerfile` if the app runs in containers.
- **Rollback** is known and quick (redeploy the previous version), and has been tried once.
- A **staging or preview environment** that does not use production data.
- A **health check endpoint** that the host uses to detect a broken instance (liveness: the process is up; readiness: it can reach its database).
- **Feature flags** for risky or unfinished features, so they can be turned off without a deploy.
- *(Growing)* Zero-downtime releases: rolling, blue-green or canary deployments, if the host supports them.
- *(Growing)* Infrastructure as code (for example Terraform) so the setup can be rebuilt.

## 7. Observability

- **Logging:** structured logs with a request ID, no secrets (see `security.md`).
- **Know whether the launch works:** a few key events tracked (for example sign-up, first core action, payment), using a privacy-friendly tool and only with consent where the law requires it (see `legal.md`), so you can see where people get stuck.
- **Error tracking** with alerts (for example Sentry or the host's built-in error reports).
- **Uptime monitoring** on the main pages and the health endpoint, alerting a phone or email.
- **Metrics:** request rate (throughput), error rate, and latency including **p95/p99 (tail latency)**, not just averages.
- *(Growing)* **SLOs and SLIs** (a simple target such as "99% of requests under 500 ms"), with an **error budget** to decide when to slow down releases.
- *(Growing)* **Distributed tracing** once a request passes through several services.

## 8. Scaling, limits and cost

- Know the hosting limits and write them in the report: serverless timeouts, **cold starts**, function size, free-tier quotas, database connection limits, realtime connection limits.
- Servers are **stateless** before running more than one instance: sessions, rate limits and caches that live in one server's memory break or reset when there are several instances or a restart. Move them to the database, a shared cache or the platform's store when scaling out.
- Autoscaling has a maximum, so a traffic spike or attack cannot create unlimited cost. Spend caps and billing alerts are in `security.md`.
- **Memory:** no unbounded in-memory arrays or caches, and no memory leaks that make garbage collection pauses grow over time. In Node.js, no slow synchronous work that blocks the event loop. In multi-threaded runtimes, shared mutable state is thread-safe.
- A simple **load test** of the main flows at the expected peak (for example with k6 or Artillery) before a big launch, checking tail latency.
- **Networking basics:** DNS records correct, servers use synchronized time (token expiry and signatures break under **clock skew**), HTTPS (TLS) everywhere, including encryption in transit between your own services and the database. HTTP/2 or HTTP/3 is usually handled by the host or CDN.
- *(Growing)* Protection at the edge: a **WAF** and **DDoS protection** from the host or CDN for public apps that attract abuse.
- *(Growing)* **API versioning** (for example `/v1`) before outside clients or old mobile app versions depend on an API; old app versions keep working after backend changes. Libraries and public APIs follow **semantic versioning** with a changelog.
- *(Growing)* **Secrets management** with a rotation schedule, including token signing keys (**JWT key rotation** with overlap so active sessions survive), and minimal-permission access (**IAM**) for cloud accounts, CI and service accounts.
- **Dependencies:** keep them up to date in small steps rather than one painful upgrade later (avoid dependency hell); remove unused ones.
- **Supported versions only:** the language runtime (for example Node.js), framework and database are versions that still get security fixes. Look up their end-of-life dates and flag anything past it or within six months of it.
- **Cost forecast:** estimate the monthly bill at about 100, 1,000 and 10,000 active users, from the services the app actually uses (hosting, database, storage, bandwidth, email, SMS, AI calls, maps). Look up current prices when you run, show the assumptions, label it an estimate, and name the first plan limit the app will hit. Use the numbers for the billing alerts.
- **Domain and certificates don't lapse:** the domain is set to auto-renew with a working payment method, certificates renew automatically, and both expiry dates are recorded (live mode checks them from outside; see `live.md`).

- **When a third-party service is down** (payments, email, AI, maps, the auth provider), the app shows a clear message for that feature and the rest keeps working, instead of a blank page or an endless spinner. Users aren't charged or left with half-finished actions.

## 9. Incidents and recovery

- A short **incident plan** in the repo: who gets alerted, how to roll back, how users are told (status page or post).
- **On-call**, even for a solo developer: alerts reach a phone.
- A **postmortem** template for production incidents: what happened, impact, cause, what changes.
- **Disaster recovery:** how much data can be lost (backup frequency) and how long a full restore takes, written down and tested once.

## 10. Later: large-scale topics

Record these as "Later" unless the app already needs them. Note the signal that would make each one worth doing:

- Load balancing, reverse proxies and API gateways (beyond what the host already provides)
- Docker orchestration with Kubernetes and Helm charts; service discovery
- Horizontal and vertical scaling strategy, autoscaling policies across services
- Read replicas, sharding, partitioning, replication, leader election
- CAP theorem trade-offs, eventual consistency, distributed locks, distributed transactions and the saga pattern
- Multi-region deployment and failover; chaos engineering
- gRPC, TCP vs UDP choices, network partitions
- Advanced cost optimization across many services
