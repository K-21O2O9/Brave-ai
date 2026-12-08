# K2-X Security Policy

## Reporting

Report suspected vulnerabilities privately to k210209.studios@gmail.com. Include the affected deployment/commit, safe reproduction steps and potential impact. Never send passwords, API keys, private access tokens or another user's content. Do not publish an exploitable report before a coordinated fix.

## Safe testing

Only test systems and accounts you own or have explicit written permission to assess. Do not access another user's records, perform denial-of-service tests, social engineering, destructive testing or high-volume scanning.

## Security architecture observed in source

- K2-X API routes require a Supabase Bearer session, verify the Studio authorization function and independently verify the session identity.
- The API associates document and job records with the authenticated user ID; client-supplied user IDs must never be trusted.
- A permanent administrator identity is checked against the verified authentication identity. Admin access must be tested only with the actual privileged account.
- K2-X uses Neon PostgreSQL for application records, Render for hosting and selected cloud AI providers only when configured.
- Shared Studio file authentication and metadata are separate from Backblaze B2 binary storage.

These source observations are not a production penetration test or guarantee. The deployed settings and database permissions must be independently checked.

## Before public release

- [ ] Verify every document, revision, job, message, knowledge and account route enforces the intended per-user ownership policy.
- [ ] Test two normal accounts and the administrator account; verify no user can list, read, update, export or delete another user's documents or jobs.
- [ ] Audit Neon credentials, privileges, network access, TLS, backups and deletion procedures.
- [ ] Verify Supabase Auth settings, Studio authorization Edge Function, RLS policies and account deletion.
- [ ] Verify Backblaze bucket privacy, application-key bucket restriction, capabilities, object paths, versions, lifecycle and cleanup.
- [ ] Add and test rate limits, request-size limits, concurrency caps and abuse controls for research and AI endpoints.
- [ ] Verify Render environment variables and secrets; never put cloud provider credentials in client JavaScript or committed files.
- [ ] Keep cloud AI credentials server-side; make provider choice and data transmission clear to users.
- [ ] Verify CORS, CSRF protections, CSP, security headers, error responses and log redaction on production.
- [ ] Test cancellation, timeouts, prompt/document size limits and denial-of-service resistance.
- [ ] Review the external research and model-download network requests and disclose them in the Privacy Policy.
- [ ] Establish backup restoration, incident response and breach-notification procedures.

## Scope

This policy applies to K2-X source and services controlled by the project operator. Render, Neon, Supabase, Backblaze, Cloudflare, Google, Groq, research providers and CDN providers operate their own infrastructure. This document does not certify their security or the deployed K2-X configuration.
