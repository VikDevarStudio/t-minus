# Booking pack

Part of the t-minus skill. Read this when users book slots, rooms, tables, appointments, rentals or stays. It adds to time zones in `../reliability.md` and race conditions in `../operations.md` 1. Test on a local copy; move the clock as in `../time-machine.md`.

- **Last-slot race.** Test: two test users book the last slot with parallel requests, 20 times. Proof: exactly one wins every time (a database constraint or lock, not a check-then-insert).
- **Holds expire.** Test: start a booking, abandon it, move the clock past the hold time. Proof: the slot is free again and the abandoned booking can't be paid later.
- **Edits can't double-book.** Test: move an existing booking into an occupied slot, or extend it over another booking. Proof: refused.
- **Daylight-saving days.** Test: book a slot inside the hour that is skipped or repeated on a DST change day, and a weekly recurring booking that crosses the change. Proof: the slot exists or is refused clearly, and recurring bookings keep their local time.
- **Venue time zone.** Test: book from a browser in another time zone. Proof: times are shown in the venue's zone (labelled), and confirmations and reminders agree.
- **Lead time and past dates on the server.** Test: send a booking for yesterday, for five minutes from now when the minimum is a day, and for further ahead than allowed. Proof: refused by the server.
- **Cancellation policy edges.** Test: cancel one minute before and one minute after the cutoff, from another time zone, and after a partial refund. Proof: the refund matches the written policy exactly (`../promises.md`), and refunds can't exceed what was paid (`../abuse.md` 1).
- **No-shows and check-in.** Test: mark a no-show, then try to cancel for a refund. Proof: follows the policy; staff actions are logged.
- **Calendar invites don't leak.** Test: open the invite file (ICS) a booking sends. Proof: no other guests' emails, no private notes, no staff phone numbers; invite links can't be guessed.
- **Resource and staff limits.** Test: book the same staff member or room in two places at once. Proof: refused.
