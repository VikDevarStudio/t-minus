# Delivery pack

Part of the t-minus skill. Read this when couriers or drivers pick up and drop off orders. Test on a local copy with customer, merchant and courier test accounts.

- **Courier races.** Test: two courier test accounts accept the same order in parallel, 20 times. Proof: exactly one gets it.
- **State changes follow the real order.** Test: mark delivered before picked up, cancel after pickup, mark ready after cancellation, reassign after delivery. Proof: each refused by the server (see `lifecycle.md`).
- **Cash on delivery reconciles.** Test: record cash collected for a day of test orders, then remit less. Proof: each courier's cash balance shows the gap, and orders can't be marked paid twice.
- **Proof of delivery.** Test: as the courier, read the delivery PIN before arriving; upload a photo from a different time or place. Proof: the PIN appears only to the customer; photos carry server time, and location if the app promises it.
- **Masked contacts.** Test: read the order data a courier and a customer each get. Proof: phone numbers are masked or relayed, and the relay stops working after the delivery ends.
- **Courier privacy.** Test: as a customer, track a courier after delivery and after their shift. Proof: location stops; the courier's full name and personal phone aren't shown beyond what the app promises.
- **Addresses.** Test: as a courier, open past orders. Proof: customer addresses disappear from the courier's view after delivery.
- **Tips and adjustments.** Test: change a tip after delivery and refund part of an order. Proof: the courier's pay follows the written rules, once (`marketplace-money.md`).
