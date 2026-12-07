# Shared Studio Accounts & Storage

## Canonical identity
Supabase Auth is the canonical identity provider for Docu Blend Studio and K2-X. The legacy Cloudflare D1 identity service remains untouched for compatibility until a separate user-data migration is planned and approved.

## Shared storage contract
- Private bucket: `studio-shared`
- Default per-account quota: 50 MiB shared across both applications
- Administrator-adjustable quota: 1 MiB–5 GiB
- Retention: seven days from server-assigned creation time
- Object path: `<auth-user-id>/<app-id>/<reservation-uuid>`
- Allowed app IDs: `docu-blend`, `k2-x`
- Database reservation is required before upload.
- Storage objects are private and accessed only through authenticated requests.
- Users can read/delete only their own reserved objects.
- A reservation cannot be removed while its storage object still exists.
- Reservation metadata is immutable after creation.
- Server-side trigger serializes quota reservations to prevent concurrent over-allocation.

## Administrator console
The shared account panel exposes administration only to the verified account listed in `studio_admins`. The `studio-admin` Edge Function independently verifies the bearer token, confirmed email, and server-side allow-list. It supports account search/listing, suspension/restoration, quota updates, account deletion with storage cleanup, and an audit trail. Never expose the service-role key to either browser application.

## Email links
Both applications consume Supabase Auth URL-fragment tokens, clear those credentials from browser history, support email verification redirects, and provide password-reset completion. SMTP delivery and production redirect allow-list configuration remain dashboard tasks.

## Expiry
The `studio-expire-files` Edge Function removes expired objects and then their database reservations. A pg_cron job invokes it daily using a random token stored in Supabase Vault; the function validates only its SHA-256 hash stored in a private table. The token itself is not stored in GitHub.

## Migrations
Production schema migrations are stored in `supabase/migrations/`. Keep these files synchronized between the two repositories; apply each migration only once to the shared Supabase project.

## Secrets
Do not commit service-role keys, Cloudflare API tokens, SMTP passwords, or other secrets.
