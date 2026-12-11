---
description: t-minus lite launch mode - a read-only war room for launch day. Walks LAUNCH_DAY.md step by step, watches the site, logs and payments with read-only tools, alerts with the exact action, and ends with a launch-day log and a fix-tomorrow list
argument-hint: "[optional: the site URL and the time the launch starts]"
---

Use the t-minus-lite skill in **launch** mode on this project. Follow section 8, "Launch war room", in `references/drills.md`: read `LAUNCH_DAY.md` first (if there is none, say so and offer full mode), confirm the owner runs every URL, then watch only with plain page loads spaced minutes apart and read-only connectors that are already connected, or numbers the owner pastes. Walk the launch steps with the owner, compare each signal with its trigger, and when one fires, give the exact action. Never deploy, roll back, change settings or post anything yourself; every action in production is the owner's. Finish with `.t-minus/launch-day-log.md` and a fix-tomorrow list.

Site, start time or notes from the user: $ARGUMENTS
