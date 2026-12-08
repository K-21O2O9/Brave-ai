# Live Data-Flow Register — K210209 Studios apps

**Evidence snapshot: 8 December 2026.** This is a technical inventory based on repository code and account configuration metadata. It is not a legal determination, does not prove a lawful transfer mechanism, and must be rechecked whenever a provider, region, environment variable, endpoint or data flow changes.

## Confirmed infrastructure locations

| Service | Confirmed deployment/region | Data or role | Evidence and limitations |
| --- | --- | --- | --- |
| Render — K2-X web service | Singapore | Application runtime, request handling, server-side provider calls | Render service configuration reports region `singapore`. |
| Render — Docu Blend Studio web service | Singapore | Application runtime, uploads, proxy/API requests | Render service configuration reports region `singapore`. |
| Neon Postgres | AWS `ap-southeast-1` (Singapore) | K2-X documents, revisions, jobs and related application records | Neon project metadata reports `aws-ap-southeast-1`. |
| Supabase | `ap-southeast-1` (Singapore) | Docu Blend Studio Auth, account metadata, file metadata, folders, quotas, Terms records and Edge Functions | Supabase project metadata reports `ap-southeast-1`. |
| Backblaze B2 | **Not confirmed in this snapshot** | Docu Blend Studio file objects and versions | Render exposes the variable name `B2_REGION`; secret values were not read. Confirm the actual bucket region and account location in Backblaze. |

## Providers and external destinations

| Provider / destination | What may be sent or observed | Current evidence | Still required |
| --- | --- | --- | --- |
| Google Gemini | Prompts and document text when the Gemini provider is selected | K2-X Render environment contains the key name `GEMINI_API_KEY` and model setting `GEMINI_MODEL`; values were not read | Confirm active provider, exact API endpoint, account terms, retention/training settings and transfer disclosures. |
| Groq | Prompts and document text when the Groq provider is selected | K2-X Render environment contains `GROQ_API_KEY` and `GROQ_MODEL`; values were not read | Confirm active provider, exact endpoint, terms, retention/training settings and transfer disclosures. |
| Cloudflare | Requests and potentially prompts/document text if the Cloudflare AI route is enabled | K2-X Render environment contains `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`; values were not read | Confirm whether this route is live, which Cloudflare product/account processes content, location, retention and terms. |
| GitHub | Repository names/content fetched for K2-X knowledge/import workflows; API request metadata | K2-X Render environment contains `GITHUB_TOKEN`; value and token scopes were not read | Confirm allowed repositories, token least-privilege scope, private-repository handling and GitHub terms. |
| Hugging Face | Model weights/configuration downloaded by browsers; request metadata and IP address | K2-X model repositories are pinned to immutable revisions | Confirm each model's converted-artifact licence, notices, model terms and applicable hosting/transfer disclosures. |
| jsDelivr / esm.run | JavaScript module requests and browser request metadata | K2-X WebLLM entry and Docu Blend PaddleOCR module use versioned module URLs | Preserve exact response hashes and transitive dependency inventory; review provider terms and privacy. |
| Tesseract / projectnaptha | OCR language data requests and browser request metadata | Docu Blend Studio fetches versioned 4.0.0 language data through its API route | Confirm mirror equivalence, per-language hashes, host location/terms and retention. |
| Paddle model host | OCR model archive requests and browser request metadata | Docu Blend Studio uses the versioned `paddle3.0.0` archive path | Confirm exact archive hashes, internal file metadata, licence and hosting/transfer terms. |
| Google Fonts | Font-family requests and browser request metadata | Font CSS uses Google Fonts with system-font fallbacks | Confirm whether requests are direct or proxied in the deployed build and disclose the destination accordingly. |
| AccuScan raw GitHub source | Model-file request through the app proxy and request metadata | URL is pinned to an immutable source commit | Hash the exact bytes and confirm proxy behavior, cache retention and licence attribution. |

## Data categories and purposes

| Data category | Purpose | Main storage/processing location | Retention/deletion evidence |
| --- | --- | --- | --- |
| Account email, Auth ID, session and security metadata | Authentication, access control, account support and security | Supabase Auth; application logs may also contain request metadata | Exact Auth/log retention and session revocation schedule must be documented and tested. |
| Document content, revisions, jobs and file metadata | Document editing, generation, storage, retrieval and user isolation | K2-X: Neon and Render runtime. Docu Blend Studio: Backblaze B2 for objects, Supabase for account/file metadata, Render runtime | Account deletion and object-version deletion are not fully end-to-end verified; see the operational audit/runbooks. |
| Prompts, extracted text, OCR output and generated content | User-requested AI/document functions | Browser for local inference/OCR; selected external AI provider if cloud mode is used | Determine actual provider selected in production and document provider retention/training controls. |
| Repository content and imported source files | K2-X knowledge/import feature | GitHub API and K2-X runtime | Define source allowlist, retention, refresh/deletion and user visibility. |
| IP address, browser/device details, errors and security logs | Abuse prevention, diagnostics, rate limits and service security | Render, Supabase, Neon and provider logs | Obtain provider retention periods and establish a project-level retention schedule. |
| Support messages and rights requests | Customer support and privacy/copyright handling | Support mailbox and any connected service | Define mailbox access, retention and deletion schedule. |

## Security and privacy controls observed / outstanding

### Observed in account configuration or repository records
- Both Render services are deployed in Singapore and publicly reachable; their current IP allowlist includes `0.0.0.0/0`. Public reachability must be protected by application authentication, rate limits and abuse controls.
- Neon project region is AWS Singapore. K2-X database RLS and FORCE RLS were previously verified on the document/revision/job tables, but the restricted application-role tests and Render role switch remain outstanding in the K2-X release checklist.
- Supabase RLS and storage policies were audited and tightened on 8 December 2026; see `SUPABASE_AUDIT.md`.
- Supabase's current security advisor reports **Leaked Password Protection Disabled**. The connected Supabase tools available for this audit do not expose the Auth password-security setting, so it must be enabled in the Supabase Dashboard and verified with a fresh security-advisor check.
- Docu Blend Studio has a scheduled Backblaze expiry cleanup flow. The configured B2 key was previously found to have excessive bucket/key-management and governance-bypass capabilities; rotate to a bucket-restricted file-only key and verify the new key before revoking the old one.
- The account-deletion flow has been deployed, but a disposable-account cross-service end-to-end test is still required.
- K2-X cloud AI and GitHub integrations have environment-variable names configured. The secret values were intentionally not read or copied into this register.

### Outstanding operator evidence
1. Record the active K2-X `AI_PROVIDER` value and confirm which providers actually receive prompts/document content.
2. Confirm Backblaze bucket region, privacy/access settings, key scope, object-version deletion and backup retention.
3. Confirm exact Render, Supabase, Neon, Backblaze, AI-provider, GitHub, OCR/model-host and CDN contractual terms and international-transfer safeguards.
4. Record lawful basis and controller/processor roles for each processing purpose.
5. Establish retention periods for account data, documents, revisions, prompts, logs, backups and support records; test deletion including backups where applicable.
6. Complete two-account isolation tests, account deletion tests and restricted database-role tests.
7. Confirm the Mauritius Data Protection Office registration category and route for the actual operator, including any individual/minor/guardian requirements; retain written guidance and any certificate.
8. Obtain case-specific advice on DPO designation under the 2026 regulations effective 1 January 2027.
9. Ensure the public Privacy Notice, Terms and support contact exactly match the deployed services and actual data flows.

## Handling rules

- Never commit API keys, access tokens, database URLs, B2 secrets, account identifiers or private identity documents.
- Do not infer that a provider is inactive merely because a key was not read; the presence of an environment-variable name is evidence of configuration, not proof of runtime selection.
- Do not claim that all data remains in Mauritius. The confirmed Render, Neon and Supabase regions in this snapshot are Singapore.
- Update this register only from verified configuration, code or provider documentation. Mark unknowns explicitly instead of guessing.


## K2-X database isolation evidence (8 December 2026)

Read-only catalog inspection of the live Neon project confirmed:

- `public.k2_documents`, `public.k2_document_revisions` and `public.k2_document_jobs` all have both RLS and FORCE RLS enabled.
- Each table has an owner-scope policy for `k2x_app` and `k2x_runtime`, using transaction-local `app.k2x_user_id` for both `USING` and `WITH CHECK`.
- `k2x_app` and `k2x_runtime` are login roles with `rolsuper=false` and `rolbypassrls=false`; the `neondb_owner` role has `rolbypassrls=true`.
- The database currently contains one distinct real document owner, so a genuine two-account isolation test cannot be completed using existing data.

**Still unverified:** the live Render `DATABASE_URL` value was not read, so its actual database role cannot be confirmed. A restricted-role SQL test could not be run through the connected Neon query path because it does not have the `k2x_app` password credential; attempting to switch from the owner session with `SET ROLE` was denied. No production connection string was replaced and no Render deployment was triggered. The operator must verify that Render uses `k2x_app`, then run own-account, other-account, missing-context and cross-account-write tests using two disposable accounts.
