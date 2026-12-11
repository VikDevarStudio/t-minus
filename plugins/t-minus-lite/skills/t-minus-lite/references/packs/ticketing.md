# Ticketing pack

Part of the t-minus skill. Read this when the app sells or issues event tickets, passes or vouchers with a code that is checked at the door. Test on a local copy with stubbed payments.

- **No overselling.** Test: buy the last tickets with parallel requests from several test users. Proof: sold count never exceeds capacity.
- **Holds and queues are fair.** Test: hold tickets in a cart and never pay; move the clock. Proof: holds expire and return to sale; one account can't hold the whole event.
- **Purchase limits on the server.** Test: buy more than the per-person limit across several requests and with several test accounts on one card. Proof: limits hold per account and per payment method where promised.
- **Codes can't be forged.** Test: change one character of a ticket's QR or code and scan it. Proof: refused; codes are signed or random and long.
- **One entry per ticket.** Test: scan the same ticket twice, including a screenshot scanned on two devices at once and two offline scanners that sync later. Proof: the second scan is refused or flagged.
- **Transfers and resale.** Test: transfer a ticket, then scan the old code. Proof: the old code is dead; resale price caps are enforced if the app promises them.
- **Cancelled events.** Test: cancel an event with sold tickets. Proof: buyers are told, refunds run once each, and codes stop working.
- **Fees shown up front.** Test: compare the first price shown with the checkout total. Proof: they match, or every fee is shown before paying. Some places have rules on all-in ticket pricing (for example a US FTC fee rule); check the current text.
- **Name changes and ID checks.** Test: change the name on a ticket through the API, past any allowed count or deadline. Proof: follows the event's rules and is logged.
- **Event time zone.** Test: view an event from another time zone. Proof: the event's local time is shown and labelled.
