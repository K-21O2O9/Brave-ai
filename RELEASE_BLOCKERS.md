# Release Blockers — Do Not Treat as Legally or Technically Cleared

**Current status: NO-GO for unrestricted public production.** Repository documentation has been improved, but several items cannot be completed through GitHub edits alone.

## Critical external actions

1. **Mauritius data-protection status:** The Data Protection Act 2017 section 14 states, subject to section 44, that a person must not act as a controller or processor unless registered. The Mauritius Data Protection Office's controller guidance says the scope includes organisations and sole traders that process personal data. The operator must obtain a written answer from the Office or qualified Mauritius counsel on controller/processor roles, any section 44 exception, registration, DPO designation and international transfers. Current official starting points:
   - [Data Protection Office — Registration/Renewal](https://dataprotection.govmu.org/Pages/Home%20-%20Pages/Take%20Action/RegistrationRenewal-of-ControllersProcessors.aspx)
   - [Controller application guide](https://dataprotection.govmu.org/Documents/Guides/Guide_for%20Controller_Application.pdf)
   - [Data Protection Act 2017](https://mitci.govmu.org/Documents/Legislations/Data%20Protection%20Act%202017.pdf)

2. **Age and legal capacity:** The creator is under 18. A parent/guardian and qualified Mauritius adviser must confirm who can operate the service, sign provider/data-processing agreements, submit DPO registration, accept liability and publish the necessary operator disclosures. A repository policy cannot confer legal capacity.

3. **Copyright ownership and permissions:** No automated tool can grant permission on behalf of an image/font/model/library author. Confirm actual ownership of each original work and obtain signed written permission wherever an asset's licence does not allow the intended use. Keep proof privately. A copyright notice cannot create ownership.

4. **Third-party licence evidence:** K2-X's lockfile has 141 package instances. The licence metadata gate passes with 140 declared licence fields and one documented fallback for png-js@1.1.0; the latest generated installed-package scan covered 131 package versions with zero manual licence-file reviews. Seven npm tarballs omit their own licence file but have fallback texts and provenance. The png-js fallback matches the current upstream project's MIT text and an independent third-party 1.1.0 notice, but the exact 1.1.0 tarball or immutable tag was not retrieved, so this remains a legal review blocker. Compound licence declarations for JSZip and pako need explicit review. Rerun the complete inventory against the final release lockfile. No unknown licence has been invented or silently marked cleared. K2-X model weights still require exact repository/conversion provenance and file-hash checks.

5. **Production security and privacy:** Production Neon catalog inspection confirms RLS and FORCE RLS on documents, revisions and jobs. A separate NOBYPASSRLS login role, k2x_runtime, has been created and tested in a production SQL transaction: a second synthetic owner could not read, update or delete another owner's document, revision or job. Render must still switch DATABASE_URL to the k2x_runtime connection string. K2X_SKIP_SCHEMA_INIT=true is already saved in Render. The Render connector cannot read the DATABASE_URL secret, so the live connection role remains unverified. If it is neondb_owner (BYPASSRLS), it bypasses these policies. GitHub access does not expose Render or Backblaze secrets. Verify rate limits, bucket policies, cleanup schedules, retention/versioning, provider regions, secrets, CORS/CSP and account deletion.

## Code-level improvements in this branch

- Corrected legal and product documentation to use Docu Blend Studio instead of the legacy PageCraft name in primary documents.
- Clarified that the current product is free, with no subscriptions, paid features or advertisements.
- Documented actual provider categories identified in source: Supabase, Backblaze B2, Neon, Render, optional cloud AI providers, research services, fonts/CDNs and OCR/model downloads.
- Corrected cloud-storage wording: Backblaze B2 stores file objects; Supabase provides auth/metadata functions; K2-X uses Neon for its app data.
- Made the asset proxy fail closed without a configured exact-host allowlist, use HTTPS-only URLs, reject redirects and omit wildcard CORS.
- Added release and production checks that must remain open until verified.

## No guarantee

These changes reduce known documentation and code risks. They do not provide immunity from lawsuits, prove all third-party rights, certify compliance, or confirm production configuration. Keep the release blocked until the external actions above are resolved and evidenced.


## Cross-app account deletion deployment dependency

K2-X now stages an admin-only Neon cleanup endpoint for document jobs, revisions and documents under the target owner's RLS context. It is not live until this branch is merged and the Render service is deployed. The matching Docu Blend Studio Supabase Edge Function calls it before deleting the shared Auth identity. Deploy K2-X first, then deploy the Supabase function and updated account UI, then test with a disposable account. Do not claim account-wide deletion is complete before the two deployments and an end-to-end test succeed. See ACCOUNT_DELETION.md and the Docu Blend Studio ACCOUNT_DELETION_RUNBOOK.md.


## Model attribution and provenance

The optional Pro tier uses a Meta Llama 3.1 8B MLC quantisation. The model selector, footer and public third-party notice now display the required “Built with Llama” attribution, and the Meta Community License text is retained in licenses/LLAMA-3.1-COMMUNITY-LICENSE.txt. The Lite and Standard tiers use SmolLM2 MLC quantisations based on Apache-2.0 models; the WebLLM runtime is Apache-2.0. Before release, record the exact Hugging Face repository commit SHA, MLC model manifest and hashes for every model file actually downloaded, and verify the applicable terms for the quantised model repositories. Do not rehost or redistribute model weights without confirming all conditions.
