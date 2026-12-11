---
description: t-minus incident mode - something is broken in production; find the likely cause from logs, deploys and commits, propose the smallest safe hotfix with a rollback, test it on a local copy, and keep a running incident note
argument-hint: "[what you see: symptoms, when it started, who is affected]"
---

Use the t-minus skill in **incident** mode. Follow `references/incident.md`: open the incident note with a timeline, read logs, recent deploys, commits and related code (connectors only if already connected, read-only calls only), rank the likely causes, reproduce on a local copy, and propose rollback or the smallest hotfix with a way back, tested locally first. Never deploy, roll back, restart, change settings or data, or post to users without the owner's yes for that action.

Symptoms and notes from the user: $ARGUMENTS
