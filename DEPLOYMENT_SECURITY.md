# K2-X production deployment security

## Neon document isolation

The migration at migrations/20261208_k2x_document_row_security.sql creates a restricted runtime role named k2x_app and enables/forces row-level security on:

- k2_documents
- k2_document_revisions
- k2_document_jobs

The policies compare owner_id with the transaction-local setting app.k2x_user_id. The application sets this value only after the request's Supabase access token has been verified, using the account ID returned by Supabase Auth. The value is set with set_config(..., true) inside a database transaction, so it is reset automatically when the transaction ends and cannot leak to the next pooled connection request.

The production Neon catalog currently shows ENABLE ROW LEVEL SECURITY and FORCE ROW LEVEL SECURITY on all three document tables, with owner-scope policies for k2x_app. The migration is present in the repository. The current connector session cannot log in as k2x_app (it is NOLOGIN), and SET ROLE is not permitted from the owner connection, so I could not independently reproduce the owner/other-user policy test in this continuation. Do not treat policy execution as end-to-end verified until it is tested with the actual restricted runtime credential.

**Activation is still pending:** the k2x_app role is currently NOLOGIN. The neondb_owner role has BYPASSRLS and will bypass the new policies. Render must use the restricted k2x_app connection before database-level isolation is active for application requests. The live Render DATABASE_URL role was not independently verified here.

## Required Render environment

After confirming the correct Render workspace and K2-X service:

1. Set a strong, unique password for the Neon role k2x_app. Do not commit it or paste it into chat.
2. Obtain a Neon connection URI for the production branch using database neondb and role k2x_app. Prefer the pooled endpoint for a web service with concurrent requests; keep SSL required.
3. Update Render's DATABASE_URL to that URI.
4. Set K2X_SKIP_SCHEMA_INIT=true. The restricted role intentionally has no schema-owner/DDL privileges; schema changes must be applied through reviewed migrations.
5. Deploy and verify the service starts, can read/write a document and job, and can create/read a revision.
6. Test with two separate authenticated accounts: each must see only its own documents, revisions and jobs. Verify a cross-account read/update/delete attempt returns not-found/denied.
7. Confirm logs contain no database URL, password, access token, prompt body or document content.

Do not grant k2x_app membership in neondb_owner. Do not give k2x_app BYPASSRLS, SUPERUSER, CREATEROLE, CREATEDB, schema CREATE, TRUNCATE or trigger privileges.

## Startup schema initialization

For local development, the application may continue to initialize schema automatically. Production must use the reviewed migration and K2X_SKIP_SCHEMA_INIT=true. New schema changes must be committed as migration files and applied through the Neon migration workflow before deploying code that depends on them.

## Other production checks

- Keep the Supabase service-role key and Neon owner connection string out of the K2-X runtime environment if not required by runtime code.
- Store only the restricted k2x_app connection string as DATABASE_URL.
- Keep all AI provider keys in private environment variables; do not commit them.
- Configure provider-level rate limits/WAF for document generation, export, research and repository import.
- Confirm Render backups/log retention and Neon backup/restore procedures.
- Keep the access key separate from authentication; it is only an extra instance gate.
