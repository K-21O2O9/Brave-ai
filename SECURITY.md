# K2-X Security Policy

## Reporting

Report security vulnerabilities privately to k210209.studios@gmail.com. Include the affected release/commit, URL, concise description, safe reproduction steps and likely impact. Do not publish exploitable details in public issues.

Do not access, change, download or disclose another person's documents. Do not perform denial-of-service testing, destructive testing, social engineering or testing on systems without permission.

## Source-visible controls

- API requests other than health checks require a verified Supabase Bearer session.
- The server verifies the session using the Studio authorization service and verifies the identity directly with Supabase Auth.
- User identity is derived from the verified token, not from a client-provided user ID.
- User document, revision and job methods scope database queries to the verified owner ID.
- Non-user routes are restricted to administrator accounts by the server allowlist.
- The server adds no-store response headers for API calls and basic security headers.
- The optional K2-X instance key is sent in a header; URL query-string key access has been removed.

These controls are visible in source code. They are not proof of production database permissions, deployment security or a completed penetration test.

## Outstanding production controls

1. Confirm Neon roles, connection scope, network access, backups and access logs; document owner filters are not equivalent to database row-level security.
2. Add provider-level WAF/rate limits for document generation, import, research, export and AI endpoints. In-memory counters do not reliably protect multiple server instances.
3. Protect Render secrets, especially DATABASE_URL and all AI provider credentials. Never commit secrets.
4. Verify Supabase project settings, token validation, Edge Function authorisation and account deletion.
5. Confirm which AI provider is active and ensure user consent/notice before cloud submission.
6. Review prompt/document logging and ensure secrets or entire document contents are not written to application logs.
7. Confirm backup retention and deletion for Neon, Render and third-party AI providers.
8. Test per-user isolation by attempting cross-account document, job and revision access.
9. Perform dependency and model provenance scans on the exact production release.
10. Maintain an incident register, recovery procedure and breach response plan.

## Scope and response

This policy covers only K2-X application systems controlled by the operator. External hosting, database, identity, GitHub, AI and research services have separate security programmes. No fixed response-time guarantee is made until a staffed process exists.
