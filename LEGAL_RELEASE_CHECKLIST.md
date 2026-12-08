# K2-X public release checklist

**Release status on 8 December 2026: NOT CLEARED for unrestricted public production use.**

## Licensing and intellectual property

- [x] Record exact-version upstream source evidence for `png-js@1.1.0`: immutable source commit, versioned package.json, MIT LICENSE blob SHA and lockfile tarball integrity. Retain the caveat that npm metadata omits the licence field and no separate npm provenance attestation is available.
- [ ] Run `npm ci && npm run licenses && npm run licenses:check`; every exact installed package/version must have a notice and no provisional dependency evidence.
- [ ] Review the seven fallback package notices and their source evidence against the exact locked versions.
- [x] Pin each MLC model to an immutable Hugging Face revision and make the browser loader resolve those commits.
- [x] Record the complete immutable-revision file lists and per-file SHA-256 hashes for all three MLC model repositories (automated report: `licenses/runtime-asset-hashes.json`; aggregate hashes: `licenses/model-provenance.json`).
- [ ] Obtain and review conversion/build provenance, exact converted-artifact licensing and applicable licence/NOTICE for each MLC model.
- [ ] Review the exact MLC-converted SmolLM2 artifacts rather than relying only on the base-model licence.
- [x] Keep the K2-X Pro tier disabled in the browser until the operator review is complete; the release restriction is enforced in `public/local-ai.js` and recorded in `licenses/model-provenance.json`.
- [ ] Review and record operator acceptance of Meta's Llama 3.1 Community License and Acceptable Use Policy before enabling or distributing the Pro model; preserve required attribution and notices.
- [x] Pin the three compiled WebLLM model-library WASM files to an immutable binary-mlc-llm-libs commit and record each SHA-256 (`licenses/runtime-asset-hashes.json`).
- [ ] Review the compiled model-library licence terms; the inspected binary repository revision has no root LICENSE file.
- [x] Capture and hash the complete discovered WebLLM v0.2.89 ESM module graph (one resolved module; report in `licenses/runtime-asset-hashes.json`).
- [ ] Verify that the deployed browser actually receives those exact bytes, and review all runtime/model-library licence obligations before release.
- [ ] Verify actual configured Cloudflare/Gemini/Groq endpoints and provider terms/privacy disclosures.
- [ ] Verify GitHub repository import permission and public research-service use.
- [ ] Retain all third-party notices in every distributed build.

## Operator identity, ownership and regulatory review

- [ ] With a parent/guardian and qualified Mauritius counsel, confirm who is legally responsible for operating the service and who has authority to enter provider, contributor and user agreements.
- [ ] Confirm who owns each original source file, UI, logo, text and brand asset; record contributor assignments/licences.
- [ ] Complete official Mauritius Industrial Property Office searches for K2-X, Docu Blend Studio, K210209 Studios and logos. A public web search is not trademark clearance.
- [x] Create an initial, evidence-based technical data-flow register covering confirmed Render, Neon and Supabase regions plus configured external provider categories (`DATA_FLOW_REGISTER.md`).
- [ ] Reconcile the register against actual runtime provider selection, Backblaze bucket region, provider contracts, logs, backup retention and international-transfer safeguards; obtain operator/DPO confirmation.
- [ ] Ask the Mauritius Data Protection Office whether registration as controller, processor or both is required for the actual operation; follow `DATA_PROTECTION_MAURITIUS.md`.
- [ ] Ask about DPO requirements under the Data Protection (Designation, Tasks and Position of Data Protection Officers) Regulations 2026, which commence on 1 January 2027.

## Security and operational release checks

- [x] Confirm production Neon has RLS and FORCE RLS enabled on documents, revisions and jobs, with owner-scope policies for k2x_app.
- [x] Add `npm run test:rls` (`scripts/test-rls-isolation.mjs`) to verify role identity, RLS reads, missing/other-account context, and cross-owner writes inside a rolled-back transaction.
- [ ] Run `K2X_TEST_DATABASE_URL=... npm run test:rls` using the actual Render `k2x_app` connection and disposable test accounts; the connected Neon tool cannot authenticate as `k2x_app` and only one real document owner currently exists.
- [ ] Switch the Render runtime from neondb_owner (BYPASSRLS) to k2x_app and set K2X_SKIP_SCHEMA_INIT=true.
- [ ] Verify per-user document/revision/job isolation end-to-end against two real authenticated accounts after the Render role switch.
- [ ] Verify database role scope, backup access, retention and deletion; owner filters in application code are not database RLS.
- [ ] Add provider-level rate limits/WAF and test oversized request and abuse scenarios.
- [ ] Test account deletion across Neon, Supabase, logs and backups.
- [ ] Verify public Terms/Privacy/Third-Party pages match the deployed service.
- [ ] Obtain qualified Mauritius legal/data-protection review and record the exact release commit and approvals.

## Automated gates

```bash
npm ci
npm run licenses
npm run licenses:check
npm run licenses:release-check
```

The release gate intentionally fails while exact dependency/model provenance or operator approvals remain outstanding. Do not mark this checklist complete merely because the documents exist or the code builds.
