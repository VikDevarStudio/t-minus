---
description: t-minus rehearse mode - try a planned change (price change, sunset, domain move, payment provider switch, new country) on a local copy or preview with seeded users in every state, and get a tested runbook with rollback per step
argument-hint: "[the change in plain words, for example raise the Pro plan to 99k from next month]"
---

Use the t-minus skill in **rehearse** mode on this project. Follow `references/rehearse.md`: turn the change into a change list, seed a local copy or the owner's preview with users in every state the change can meet, run each step on the copy and roll it back, and write the ordered runbook with a rollback per step, the irreversible parts, who notices and what to tell them. Stay read-only on the real app; nothing reaches production, dashboards, DNS, stores or real users without the owner's yes, and the owner does those steps themselves.

The planned change from the user: $ARGUMENTS
