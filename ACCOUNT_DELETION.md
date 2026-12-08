# K2-X account-data deletion

K2-X stores document content, revisions and operation jobs in Neon PostgreSQL. These records are separate from the shared Supabase Auth identity and Docu Blend Studio's Backblaze B2 files.

## Automated cleanup route

The admin-only endpoint is DELETE /api/admin/users/:id/data. It is intentionally not in the normal USER_API allowlist. The request must carry a valid Supabase bearer token for an administrator. It is exempt from the optional shared K2-X instance key only because the following auth middleware still verifies the bearer identity and admin status.

The endpoint:
- validates the target account UUID;
- rejects self-deletion by the acting administrator;
- sets a transaction-local K2-X owner context for the target UUID;
- deletes that account's jobs, revisions and documents in that order under the same owner context; the foreign-key cascade remains a final safety net;
- returns counts for documents, revisions and jobs removed.

It does not delete the Studio Auth account, Backblaze objects, Supabase metadata, knowledge-base records, or administrator audit logs. The Docu Blend Studio Supabase admin function coordinates the cross-service sequence and calls this endpoint before deleting the shared Auth identity.

## Deployment dependency

Deploy this K2-X version before deploying the matching Docu Blend Studio studio-admin Edge Function. If K2-X is not available or returns an error, the Studio admin function must stop before deleting the Auth identity. Do not deploy only one side of the cross-service change.

## Verification

Use a disposable test account in a non-production environment:
1. Create a document, at least one revision and a document job for the test account.
2. Call the endpoint with a verified administrator token and the test account UUID.
3. Confirm the returned counts and verify the target account has zero rows in k2_document_jobs and k2_documents.
4. Confirm another account's documents are unchanged.
5. Confirm non-admin users receive 403 and malformed UUIDs receive 400.

The endpoint is idempotent. Never run it against a real account without a verified deletion request and the required operator approval.
