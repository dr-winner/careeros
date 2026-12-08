# CareerOS billing rollout

Do not promote this change until the additive `BillingReceipt` migration is applied to the intended database and test mode passes. The migration creates one table; it does not rewrite existing users, change current expiration dates, or replace lifetime access.

## Before deploying

1. In a staging database using sandbox credentials, apply the migration and test a new hosted link, MoMo prompt (including OTP), renewal link, duplicate delivery, status lookup, and expiration. Confirm the installed Moolre account returns amount and matching external reference in status responses. Verify checkout uses the sandbox hostname and separate sandbox sender settings. No real payments or payouts are needed.
2. Inventory pre-cutover outstanding Moolre links and charges. A reference issued before the migration will not be accepted automatically just because it looks like one of ours. Reconcile verified in-flight payments before cutover, or import reviewed pending orders with proven user/plan/expected amount from trusted provider records. Never import unknown references based on callback data; already applied historical payments must not be re-applied. Check pending legacy lifetime purchases against their actual plan and price; existing lifetime accounts require no backfill.
3. Apply the migration before rolling out application code. Watch callback retry rate and confirm the receipts stabilize. Roll back the app without dropping the table, and stop automated retries if running older code without receipt deduplication.

## Payouts

A pending payout retains funds until Moolre confirms success or terminal failure. A timeout, unknown response, reference mismatch, or crash around dispatch is not permission to refund or send a second transfer. Referrals page visits reconcile by the original reference; operations should monitor old processing rows and reconcile against provider records, not resend blindly. If a confirmed terminal failure needs manual correction, make that correction once in the ledger with an audit trail. Future work: scheduled reconciliation, reliable notification outbox, and signed callback verification after confirming merchant configuration.

Provider references: [payout guide](https://docs.moolre.com/guides/send-payouts/), [webhooks and callbacks](https://docs.moolre.com/guides/webhooks-and-callbacks/), [transfer status](https://docs.moolre.com/api/transfers/status/).
