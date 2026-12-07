# K2-X Identity

Central identity and private shared file storage for **K2-X** and **Docu Blend Studio**, published under **K210209♤ Studios**.

## Overview

The public landing page is available at:

- https://k2x-identity.k210209identity.workers.dev/

Visitors can open the overview, service status, storage information and policies without creating an account. Registration and sign-in are only required to use a private file library.

## Architecture

- Cloudflare Worker API for registration, login, password changes, session authorization, admin operations, storage and cleanup.
- Cloudflare D1 for accounts, sessions, storage metadata, per-account quotas, file bytes in bounded chunks, cleanup history and public aggregate statistics.
- Private D1-backed file chunks; no R2 bucket is required by this implementation.
- Hourly Worker Cron Trigger for expired-file cleanup.
- Responsive account panel shared by the two Studio applications.

The existing K2-X Neon database and document/AI features are intentionally unchanged.

## Account access

- Email + password registration; email verification is disabled.
- Passwords are hashed with PBKDF2-HMAC-SHA-256 (310,000 iterations per password).
- Passwords must be between 12 and 128 characters.
- Session tokens are random, stored as SHA-256 hashes in D1, and expire after 30 days.
- Session tokens are held in tab-scoped `sessionStorage` by the browser client.
- Signed-in users can change their password. Other active sessions are revoked after a password change.
- Email-based password recovery and verification are unavailable while email delivery is omitted. A user who loses access must contact the administrator for a manual reset.

## Administrator

The only administrator identity is **K210209.studios@gmail.com**. Administrator access requires both:
1. The exact normalized email address above.
2. A single administrator user ID pinned in the D1 `platform_settings` table.

Knowing or registering the email address alone does not grant administrator privileges.

### One-time bootstrap

Before creating or claiming the owner account, add a Worker secret named `ADMIN_BOOTSTRAP_SECRET` in the Cloudflare dashboard:

1. Open **Workers & Pages** and select `k2x-identity`.
2. Open **Settings → Variables and Secrets**.
3. Add `ADMIN_BOOTSTRAP_SECRET` as a **Secret** (not a plain-text variable).
4. Generate a long, unique random value using a password manager. Do not commit it to Git or share it in chat.

Then:
- For a new owner account, create an account using the administrator email and enter the one-time setup key in the additional field.
- If the owner email already has an account, sign in to it and use **Claim administrator access** in the account panel with the same key.

After administrator access is confirmed, remove `ADMIN_BOOTSTRAP_SECRET` from Worker secrets. The pinned administrator record remains in D1; normal administrator actions do not require the bootstrap secret.

If the owner later loses the password, temporarily add a new strong `ADMIN_BOOTSTRAP_SECRET`, use **Create account** with the designated owner email and the new password to securely recover the already-pinned owner account, then remove the secret again. The recovery flow cannot change the pinned administrator user ID.

The administrator console is available at `/admin`. It supports:
- Searching and paging through accounts.
- Editing a user's storage allocation, in MiB.
- Clearing a user's stored files and releasing the reserved quota.
- Disabling or re-enabling an account (disabled sessions are revoked).
- Generating a temporary password and revoking that user's sessions.
- Permanently deleting an account and its associated files.

The server re-checks administrator privileges on every admin API request. The administrator account cannot be disabled, deleted or reset through these controls.

## Storage policy and enforcement

- Default user allocation: **50 MiB**, shared between K2-X and Docu Blend Studio.
- Maximum individual file size: **50 MiB**.
- Default platform-wide reservation ceiling: **400 MiB**.
- Files expire seven days after upload begins.
- Supported file extensions: PDF, DOC/DOCX, PPT/PPTX, XLS/XLSX, TXT, MD, CSV, JSON, PNG, JPG/JPEG, WebP and GIF.
- File chunks are 1,500,000 bytes, below D1's 2,000,000-byte BLOB/row ceiling.
- Uploads reserve the full file size before the server accepts file chunks.
- The database enforces both per-account quota and platform capacity. Browser-side checks are only user experience; the server and D1 are authoritative.
- A file is made visible only after the server confirms every expected chunk and the total byte count.
- File ownership is checked during upload, chunk write, read, download, cancellation and deletion.
- Failed or abandoned uploads are cleaned up by the hourly cron process; the quota reservation is retained until deletion is confirmed.

The current 400 MiB cap is a conservative small-pilot ceiling for this D1-backed design, not unlimited storage. Review Cloudflare's current database limits and the account's actual plan before increasing it.

## Deployment

Worker name: `k2x-identity`  
Worker URL: https://k2x-identity.k210209identity.workers.dev

Required binding:
- `DB`: D1 database `k2x-identity`.

Other configuration:
- `APP_ORIGINS`: comma-separated exact application origins. The Worker source allowlist includes K2-X, Docu Blend Studio, this identity portal and localhost development origins.
- `platform_capacity_bytes`: initialized to 419,430,400 bytes (400 MiB) by the schema/migration.

The D1 database and Worker already exist. The additive migration `migrations/0002_d1_chunked_storage.sql` must be applied to the existing database if it has not already been applied. Do not apply it repeatedly without checking its idempotent statements and deployed database state.

## API

Authentication:
- POST `/api/auth/register`
- POST `/api/auth/login`
- POST `/api/auth/logout`
- POST `/api/auth/change-password`
- POST `/api/auth/admin-claim` (owner email only; one-time bootstrap secret)
- GET `/api/auth/me`
- POST `/api/auth/resend` and `/api/auth/forgot` return a clear disabled response while email is not configured.

Storage:
- GET `/api/storage/files`
- POST `/api/storage/upload/begin`
- PUT `/api/storage/upload/:id/chunks/:index`
- POST `/api/storage/upload/:id/complete`
- DELETE `/api/storage/upload/:id` (cancel an unfinished upload)
- GET `/api/storage/download/:id`
- DELETE `/api/storage/files/:id`

Administrator:
- GET `/api/admin/summary`
- GET `/api/admin/users?q=&page=`
- PATCH `/api/admin/users/:id/quota`
- POST `/api/admin/users/:id/storage/reset`
- PATCH `/api/admin/users/:id/status`
- POST `/api/admin/users/:id/password-reset`
- DELETE `/api/admin/users/:id`

Public:
- GET `/api/public-stats`
- GET `/api/health`
- GET `/` or `/dashboard`: public portal
- GET `/admin`: protected administrator console UI
- GET `/client.js`: reusable account panel source

Client integrations send `X-App-ID: docu-blend` or `X-App-ID: k2-x` and a bearer session token. Storage endpoints require a valid session regardless of which application calls them.

## Legal and third-party notices

- `LICENSE` — source-code terms for this identity-service directory.
- `TERMS.md` — service-use terms.
- `PRIVACY.md` — data and privacy summary.
- This identity service does not bundle third-party JavaScript libraries. Cloudflare's platform and D1 remain subject to Cloudflare's separate terms and policies.

## Schema

See `schema.sql` for fresh installations and `migrations/0002_d1_chunked_storage.sql` for the additive chunk-storage setup on the existing database.
