# Private CV storage rollout

This change prevents **new** originals from being written to public storage. It
does not automatically make existing public objects private. No production
credentials, documents, or provider configuration are changed by this patch.

## Staging and release gate

1. Provision a **dedicated private** [Vercel Blob store](https://vercel.com/docs/vercel-blob/private-storage).
   Set its write token as the sensitive, server-only
   `CV_PRIVATE_BLOB_READ_WRITE_TOKEN` in the target environment. Do **not**
   reassign `BLOB_READ_WRITE_TOKEN`: legacy public Blob removal still needs the
   old store's token.
2. Alternatively create a dedicated [private Supabase bucket](https://supabase.com/docs/guides/storage/buckets/fundamentals),
   with no client access policies, and configure
   `CV_PRIVATE_SUPABASE_BUCKET`, `SUPABASE_URL`, and `SUPABASE_SERVICE_KEY`.
   Keep the bucket name and Supabase project stable until files have migrated.
   The app checks the bucket's privacy before any new write. The existing
   `resumes` bucket is intentionally forbidden as the new destination. Do not
   configure both destinations unless you want Blob to take precedence.
3. In Preview use **separate storage and database** credentials. Sign in with
   two test accounts. Upload a fictional CV using a disposable file. Verify
   that no direct URL is returned by the list API, the original downloads
   only as its owner, provider storage is private, and the second account
   receives 404. Test a pasted CV and duplicate upload. Delete the uploaded
   CV and verify both the object and row are gone. Bring up an isolated
   preview without private storage and confirm a file upload reports an
   actionable 503 while pasting remains available.
4. Configure and verify production storage **before** promotion; no
   server-side fallback writes a new file to public storage. Retain old
   storage credentials until migration and orphan cleanup are verified.
   Configure tested storage again after restoring a database backup.
5. Monitor upload/delete failures and new upload counts after promotion.
   If reverting, do not restore a version that writes new files publicly.
   Disable file uploads while keeping paste available until the private
   release can be restored.

## Existing public files (separate, approved operation)

Use a short maintenance window and pause resume writes/deletes so old copies
cannot race with live requests. Only a designated operator with documented
access should run this data move. Use the provider's authenticated interfaces;
never export files or object URLs into chat, email, logs, or an unprotected
working directory.

1. Inventory referenced provider objects by database metadata, plus objects
   without a current row. Count objects rather than viewing CV contents.
   Identify known legacy credentials and any stale/unrecognized references.
2. On synthetic fixtures, verify a server-side copy to the private store.
   For each referenced original, transfer with bounded server-side I/O, compare
   bytes/checksum, verify the private object is not publicly accessible, and
   update only the original row with an expected-old-reference condition. Keep
   a restricted manifest recording copy, verified row update, and old-object
   removal separately so the run can safely resume.
3. After the new row is verified, remove the old public copy using its
   provider storage API and confirm the old object is no longer available
   (allow for provider cache invalidation). Reconcile counts and report anything
   that could not be migrated; do not claim older files are private until this
   finishes. Use the manifest to retry failed operations, not public writes.
4. Investigate orphan candidates separately. The old upload route could write
   files before validation or deduplication, and old deletes left files
   behind. Do not bulk-delete from inventory alone: reconcile accounts,
   references, recent uploads and backups; obtain approval for cleanup; then
   remove verified orphans in batches.
5. Existing manually handled account-deletion requests must use object
   removal for each linked CV **before** cascading database deletion. The
   individual CV delete route now handles object removal; database cascades
   alone still cannot delete external storage. Reconcile objects separately
   after a restore or ledger failure.

Provider references remain server-side; authenticated downloads use a
non-cacheable response. Storage deletion runs first and preserves the CV row
on provider failure, returning a retry message. If metadata deletion fails
after storage deletion, retry: an already missing object is safe to remove
from the app. Uploads validate before storage and attempt object cleanup if
the database write is confirmed not to have committed. Record uncertain
compensation failures for orphan reconciliation rather than deleting blindly.
