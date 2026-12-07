# Shared Studio Accounts & Storage

## Canonical identity
Supabase Auth is the canonical identity provider for Docu Blend Studio and K2-X. The legacy Cloudflare D1 identity service remains untouched for compatibility until a separate user-data migration is planned and approved.

## Shared storage contract
- Private bucket: `studio-shared`
- Per-account quota: 50 MiB shared across both applications
- Retention: seven days from server-assigned creation time
- Object path: `<auth-user-id>/<app-id>/<reservation-uuid>`
- Allowed app IDs: `docu-blend`, `k2-x`
- Database reservation is required before upload.
- Storage objects are private and accessed only through authenticated requests.
- Users can read/delete only their own reserved objects.
- A reservation cannot be removed while its storage object still exists.
- File reservation metadata is immutable after creation.
- Server-side trigger serializes quota reservations to prevent concurrent over-allocation.

## Email links
Both applications consume Supabase Auth URL-fragment tokens, clear those credentials from browser history, support email verification redirects, and provide password-reset completion. SMTP delivery and production redirect allow-list configuration remain dashboard tasks.

## Expiry
The `studio-expire-files` Edge Function removes expired objects and then their database reservations. A pg_cron job invokes it daily. Verify the function's runtime secrets and cron execution logs before relying on automated cleanup in production.

## Deployment notes
The migration in `supabase/migrations/20261207222952_harden_studio_shared_storage.sql` reflects the production hardening migration. Do not copy service-role keys, Cloudflare API tokens, SMTP passwords, or other secrets into source control.
