# Release Blockers — Do Not Treat as Legally or Technically Cleared

**Current status: NO-GO for unrestricted public production.** Repository documentation has been improved, but several items cannot be completed through GitHub edits alone.

## Critical external actions

1. **Mauritius data-protection status:** The Data Protection Act 2017 section 14 states, subject to section 44, that a person must not act as a controller or processor unless registered. The Mauritius Data Protection Office's controller guidance says the scope includes organisations and sole traders that process personal data. The operator must obtain a written answer from the Office or qualified Mauritius counsel on controller/processor roles, any section 44 exception, registration, DPO designation and international transfers. Current official starting points:
   - [Data Protection Office — Registration/Renewal](https://dataprotection.govmu.org/Pages/Home%20-%20Pages/Take%20Action/RegistrationRenewal-of-ControllersProcessors.aspx)
   - [Controller application guide](https://dataprotection.govmu.org/Documents/Guides/Guide_for%20Controller_Application.pdf)
   - [Data Protection Act 2017](https://mitci.govmu.org/Documents/Legislations/Data%20Protection%20Act%202017.pdf)

2. **Age and legal capacity:** The creator is under 18. A parent/guardian and qualified Mauritius adviser must confirm who can operate the service, sign provider/data-processing agreements, submit DPO registration, accept liability and publish the necessary operator disclosures. A repository policy cannot confer legal capacity.

3. **Copyright ownership and permissions:** No automated tool can grant permission on behalf of an image/font/model/library author. Confirm actual ownership of each original work and obtain signed written permission wherever an asset's licence does not allow the intended use. Keep proof privately. A copyright notice cannot create ownership.

4. **Third-party licence evidence:** K2-X's lockfile has 141 package instances; it contains an undeclared licence for png-js@1.1.0, and compound licence declarations for JSZip and pako. The previous exact-version comparison recorded 106 package notices still missing from the shared archive. No unknown licence has been invented or silently marked cleared. K2-X model weights also require exact repository/conversion provenance checks.

5. **Production security and privacy:** GitHub access does not expose the Render, Supabase, Neon or Backblaze dashboards, secrets or private production policies. The owner must configure and test allowlists, rate limits, RLS, bucket policies, database ownership checks, cleanup schedules, retention/versioning, provider regions, secrets, CORS/CSP and account deletion in the actual services.

## Code-level improvements in this branch

- Corrected legal and product documentation to use Docu Blend Studio instead of the legacy PageCraft name in primary documents.
- Clarified that the current product is free, with no subscriptions, paid features or advertisements.
- Documented actual provider categories identified in source: Supabase, Backblaze B2, Neon, Render, optional cloud AI providers, research services, fonts/CDNs and OCR/model downloads.
- Corrected cloud-storage wording: Backblaze B2 stores file objects; Supabase provides auth/metadata functions; K2-X uses Neon for its app data.
- Made the asset proxy fail closed without a configured exact-host allowlist, use HTTPS-only URLs, reject redirects and omit wildcard CORS.
- Added release and production checks that must remain open until verified.

## No guarantee

These changes reduce known documentation and code risks. They do not provide immunity from lawsuits, prove all third-party rights, certify compliance, or confirm production configuration. Keep the release blocked until the external actions above are resolved and evidenced.

## Regulatory timing to confirm before 1 January 2027

The Mauritius Data Protection Office's 2026 Financial Guide states that the Data Protection (Designation, Tasks and Position of Data Protection Officers) Regulations 2026 come into operation on **1 January 2027**. Ask the Office or qualified Mauritius counsel whether the operator and actual processing activities require a designated officer, what exemptions or thresholds apply, and whether any registration/renewal step is needed before public users are accepted.

Official guide: [Data Protection Office — Financial Guide 2026](https://dataprotection.govmu.org/Documents/2026/Financial%20Guide%202026.pdf).

The DPO's controller guide describes registration scope as including public/private organisations, professionals and sole traders processing personal data of living individuals. A free service is not, by itself, proof of exemption. Confirm the exact legal operator and section 44 position directly with the Office.
