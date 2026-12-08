# Public Release Checklist — Docu Blend Studio and K2-X

**Status: NOT CLEARED FOR PUBLIC PRODUCTION.** This checklist records work remaining; it is not a legal opinion, security assessment or compliance certificate. The products are currently intended to be free, without ads, subscriptions or paid features. That does not remove privacy, copyright, security or other legal obligations.

## 1. Operator identity and legal capacity — external sign-off required
- [ ] Confirm the actual natural-person or legal-entity operator and rights holder; K210209 Studios is a public project name, not proof of incorporation or legal identity.
- [ ] Because the creator is under 18, obtain parent/guardian involvement and qualified Mauritius advice on capacity, liability, contracting and who may lawfully act as operator.
- [ ] Confirm all identity, contact and address disclosures required for public services.
- [ ] Confirm whether a business registration, other registration or representative is required.
- [ ] Confirm the Data Protection Act controller/processor roles, registration or any applicable exception under section 44, and any Data Protection Officer designation duties with the Mauritius Data Protection Office.
- [ ] Document all data subjects, personal-data categories, purposes, lawful bases, recipients, retention, international transfers and data-subject request procedures.
- [ ] Confirm written data-processing contracts and safeguards with relevant providers.
- [ ] Implement access, correction, deletion, objection and complaint handling.
- [ ] Adopt a breach-response process and confirm notification deadlines/recipients with qualified advice.

## 2. Copyright and brand ownership — external evidence required
- [ ] Create a private item-level authorship/ownership register for source code, graphics, UI, logos, text, templates, images and models.
- [ ] Confirm that no work belongs to a school, employer, client, contractor, collaborator or other rights holder.
- [ ] Obtain written assignments or permissions where needed; a GitHub commit or username is not an assignment.
- [ ] Maintain private evidence: original source/design files, dated drafts, commits, receipts, permission emails and signed agreements.
- [ ] Conduct trademark clearance for K210209 Studios and Docu Blend Studio in each intended market before claiming exclusive rights.
- [ ] Confirm who may sign copyright licences and permission requests.

## 3. Third-party components — release blocker until verified
- [ ] Generate a fresh software bill of materials (SBOM) for each exact production build, including transitive packages and bundled/minified files.
- [ ] Re-run the package licence collector and verify every installed package's exact version, notice and licence conditions.
- [ ] Resolve K2-X's missing licence declaration for png-js@1.1.0 before shipping any code or feature that includes it.
- [ ] Review compound declarations such as JSZip's MIT OR GPL-3.0-or-later and pako's MIT AND Zlib; document the actual licence option/conditions relied upon.
- [ ] Verify Font Awesome code/icon glyph and font licences separately; keep required CC-BY attribution and OFL text/Reserved Font Name conditions.
- [ ] Verify OCR language packs, ONNX/PaddleOCR models, AccuScan model, fonts, CDN fallbacks and model downloads against the exact distributed/runtime artefact.
- [ ] Verify each K2-X WebLLM model repository/conversion, including model cards, quantisation and exact weight provenance; review Meta Llama Community License and Acceptable Use Policy if the Llama model is offered.
- [ ] Keep complete licence texts, copyright notices and source/provenance evidence with each redistributed component.
- [ ] Obtain direct written permission from a rights holder wherever the chosen use is not permitted by the applicable licence.
- [ ] Do not describe an inventory match or package metadata as a permission or clearance.

**Inventory note:** Docu Blend's npm licence workflow has a package inventory and generated notice archive. K2-X has a separate 141-package lockfile audit snapshot dated 7 December 2026; the copied report says 34 exact-version notices were already found in the shared archive, 106 still needed notice text and 1 package needed review. The lockfile currently declares no licence for png-js@1.1.0 and contains compound licence expressions. These counts are a snapshot, not proof of compliance; refresh the audit after any dependency change.

## 4. Privacy, AI and user data
- [ ] Capture a complete live network trace for both apps and identify all API hosts, CDN/font hosts, OCR/model hosts, search sources and AI providers.
- [ ] Confirm the live provider list and regions: Render, Supabase, Backblaze B2, Neon and any enabled Cloudflare/Gemini/Groq/research/model providers.
- [ ] Confirm whether file objects, generated K2-X documents, revisions, prompts, extracted text, logs and backups are stored, and for how long.
- [ ] Test account isolation and object-path ownership with at least two ordinary accounts and an administrator account.
- [ ] Verify account deletion and file deletion across Supabase, Backblaze, Neon, scheduled cleanup and provider backups/versioning.
- [ ] Confirm cloud file expiry is actually running; seven-day expiry must be a tested retention process, not just policy wording.
- [ ] Confirm user notice/choice for every cloud AI and external research transfer.
- [ ] Make privacy pages and in-app links available before collecting account data; sync legal version with the acceptance gate.

## 5. Security — do not expose a public service before testing
- [ ] Set a non-empty exact-host `ASSET_PROXY_ALLOWED_HOSTS` value in the live hosting environment; confirm every required font/library host works.
- [ ] Confirm HTTPS-only proxy destinations and redirect rejection; keep platform egress and DNS/IP safeguards under review.
- [ ] Add platform-level/private-address controls and test DNS rebinding, redirects, IPv4/IPv6, metadata endpoints and reserved ranges.
- [ ] Add per-IP/global rate limits and abuse controls to proxy, OCR, authentication, upload, download and AI endpoints.
- [ ] Review CORS, CSRF protections, CSP and security headers on both live apps.
- [ ] Audit Supabase RLS/policies/Edge Functions, Backblaze bucket/key capabilities, Neon permissions and owner_id checks.
- [ ] Verify no secret or service-role credential is exposed in client bundles, source control, build logs or errors.
- [ ] Test upload type/size validation, malware handling, API request limits, cancellation and denial-of-service controls.
- [ ] Verify backups, recovery, monitoring, administrator audit trails and incident response.

## 6. Consumer transparency and service operation
- [ ] Confirm the current no-fee/no-ads/no-subscriptions statement is true for both live apps.
- [ ] Ensure no unsupported promises of unlimited storage, permanent cloud retention, perfect file conversion, 100% security or uninterrupted availability.
- [ ] Publish accurate Terms, Privacy, Acceptable Use, Security and Third-Party Notices links in both applications.
- [ ] Confirm terms acceptance is versioned and stored correctly for both apps.
- [ ] Provide a monitored support/privacy/copyright contact route.
- [ ] Review product names and third-party compatibility claims so they do not imply endorsement.

## 7. Final release decision
- [ ] All critical security tests passed on production-like configuration.
- [ ] The exact release SBOM and third-party notices have been reviewed and archived.
- [ ] Actual data flows, international transfers and deletion have been verified.
- [ ] Mauritius DPO registration/exception/DPO designation questions have written answers.
- [ ] Parent/guardian and qualified legal adviser have approved the operator and contract arrangements.
- [ ] The public pages match the production service.
- [ ] A named person has signed and dated the release decision.

**Do not change this status to cleared solely because this checklist or policy documents are present in GitHub.**
