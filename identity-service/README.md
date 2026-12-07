# K2-X Identity

Central identity and shared private file storage for Docu Blend Studio and K2-X, published under K210209♤ Studios.

## Architecture
- Cloudflare Workers API for registration, verification, sessions, storage authorization, and cleanup.
- Cloudflare D1 for accounts, email tokens, sessions, storage metadata, quotas, file bytes in bounded chunks, cleanup history, and public aggregate statistics.
- Private D1-backed file chunks; no R2 bucket or separate storage-provider account is required.
- Cloudflare Email Sending binding for verification, password reset, and expiry warnings.
- Hourly Worker Cron Trigger for expiry and cleanup.

The existing K2-X Neon database and document/AI features are intentionally unchanged.

## Fixed policy
- One permanent UUID per user.
- Email + password; verified email required for login.
- One 50 MiB (52,428,800 byte) allocation shared across both applications.
- A 400 MiB aggregate storage ceiling is enforced for this free D1 database, leaving headroom below its 500 MB database limit. The current single-database setup therefore supports a small pilot, not unlimited growth.
- Each file expires 7 days after upload begins. A warning is sent within 24 hours of expiry when email delivery is available.
- Files are divided into 1,500,000-byte chunks to stay below Cloudflare D1's 2,000,000-byte maximum BLOB/row size.
- Upload reservations are created before bytes are accepted. A file becomes visible only after all expected chunks have been stored.
- A user's quota is released only after the chunk deletion and file status update commit together in D1.
- File ownership is checked on every upload, chunk write, read, download, cancellation, and delete.

## Deployment state
The D1 database and Worker already exist. Apply the additive migration `migrations/0002_d1_chunked_storage.sql` before deploying the updated Worker. The R2 payment-method prerequisite is removed.

## Deploy configuration
Worker name: `k2x-identity`
Worker URL: https://k2x-identity.k210209identity.workers.dev

Required binding:
- `DB`: D1 database `k2x-identity`.

Required for verified accounts:
- Configure Cloudflare Email Sending after completing the sender-domain onboarding steps.
- Bind Email Sending as `EMAIL` and set `MAIL_FROM` to the verified sender address.
- Registration, resend, and password reset return a setup error rather than falsely claiming an email was sent when delivery is unavailable.

Other configuration:
- `APP_ORIGINS`: comma-separated exact production and local app origins. The Worker source allowlist includes the known Render app URLs and localhost development origins.
- `platform_capacity_bytes`: initialized to 419,430,400 bytes (400 MiB) to keep file reservations below the Cloudflare D1 free-database size limit. Increase only after changing the storage architecture or plan capacity.

## API
- POST `/api/auth/register`, `/login`, `/resend`, `/forgot`, `/reset`, `/logout`
- GET `/api/auth/me`
- GET `/api/storage/files`
- POST `/api/storage/upload/begin`
- PUT `/api/storage/upload/:id/chunks/:index`
- POST `/api/storage/upload/:id/complete`
- DELETE `/api/storage/upload/:id` (cancel an unfinished upload)
- GET `/api/storage/download/:id`
- DELETE `/api/storage/files/:id`
- GET `/api/public-stats`
- GET `/api/health`
- GET `/` or `/dashboard`: public aggregate infrastructure dashboard
- GET `/client.js`: reusable account panel source

Client integrations send `X-App-ID: docu-blend` or `X-App-ID: k2-x` and a bearer session token. Tokens live in tab-scoped session storage in the browser.

## Schema
See `schema.sql` for fresh installations and `migrations/0002_d1_chunked_storage.sql` for the additive migration on the already-created database.
