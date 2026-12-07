# K2-X Identity

Central identity and shared file storage service for Docu Blend Studio and K2-X, published under K210209♤ Studios.

## Architecture
- Cloudflare Workers API for registration, verification, sessions, and storage authorization.
- Cloudflare D1 for accounts, email tokens, sessions, storage metadata, quotas, cleanup history and safe public statistics.
- Private Cloudflare R2 bucket for file bytes. The bucket must not be exposed publicly.
- Cloudflare Email Sending binding for verification, password reset and expiry warnings.
- Hourly Worker Cron Trigger for expiry and cleanup.

The existing K2-X Neon database and document/AI features are intentionally unchanged.

## Fixed policy
- One permanent UUID per user.
- Email + password; verified email required for login.
- One 50 MiB (52,428,800 byte) allocation shared across both applications.
- Each file expires 7 days after upload. A warning is sent within 24 hours of expiry when email delivery is available.
- A file's quota is released only after its R2 object deletion succeeds and the D1 status update is committed.
- File ownership is checked on the server for every read, download and delete.

## Deployment state
The D1 database has been created and initialized with `schema.sql`. The Worker is deployed separately; R2 and email delivery remain setup prerequisites until enabled and verified in the Cloudflare account.

## Deploy configuration
Worker name: k2x-identity
Worker URL: https://k2x-identity.k210209identity.workers.dev

Required binding:
- DB: D1 database k2x-identity.

Required after enabling R2:
- Create a private R2 bucket named k2x-user-files.
- Bind it to the Worker as FILES (R2 bucket binding).
- Keep public development URLs disabled; files are streamed only through authenticated Worker endpoints.

Required for verified accounts:
- Onboard a sender domain in Cloudflare Email Sending. The domain must be managed by Cloudflare DNS and must pass sender DNS verification steps (SPF/DKIM/DMARC).
- Bind Cloudflare Email Sending as EMAIL and set MAIL_FROM to the verified sender address.
- The Worker checks the binding and sender address; registration, resend and reset return a setup error rather than falsely claiming an email was sent when email is unavailable.

Other configuration:
- APP_ORIGINS: comma-separated exact production and local app origins. Default source allowlist includes the known Render app URLs and localhost development origins.
- platform_capacity_bytes: optional configured aggregate ceiling. Leave zero/unset to report provider-managed capacity without inventing total Cloudflare capacity.

## API
- POST /api/auth/register, /login, /resend, /forgot, /reset, /logout
- GET /api/auth/me
- GET /api/storage/files, POST /api/storage/upload, GET /api/storage/download/:id, DELETE /api/storage/files/:id
- GET /api/public-stats
- GET /api/health
- GET /: public aggregated infrastructure dashboard
- GET /client.js: reusable account panel source

Client integrations send X-App-ID: docu-blend or X-App-ID: k2-x and a bearer session token. Tokens live in tab-scoped session storage in the browser.

## Schema
See schema.sql. The database must be initialized before the Worker is deployed.
