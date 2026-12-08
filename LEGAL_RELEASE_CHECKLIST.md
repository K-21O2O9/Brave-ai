# K2-X public release checklist

**Release status on 8 December 2026: NOT CLEARED for unrestricted public production use.**

- [ ] Confirm the operator's actual legal identity, capacity and authority to operate/contract, with parent/guardian and qualified Mauritius counsel.
- [ ] Confirm who owns each original source file, UI, logo, text and brand asset; record contributor assignments/licences.
- [ ] Complete official Mauritius Industrial Property Office searches for K2-X, Docu Blend Studio, K210209 Studios and logos; see TRADEMARK_CLEARANCE.md. A public web search is not clearance.
- [ ] Resolve or replace `png-js@1.1.0`; make `npm run licenses:check` pass using authoritative evidence.
- [ ] Collect and read every exact third-party package licence text.
- [ ] Verify WebLLM runtime and model IDs, model hashes, origin, terms and redistribution/use permission.
- [ ] Verify actual configured Cloudflare/Gemini/Groq endpoints and cloud AI disclosures.
- [ ] Verify GitHub repository import permission and public research-service use.
- [ ] Map personal-data flows, logs, retention, Neon backups, Supabase identity records and external transfers.
- [ ] Ask the Mauritius Data Protection Office whether registration as controller, processor or both is required for the actual operation; follow DATA_PROTECTION_MAURITIUS.md.
- [ ] Ask about DPO requirements under the Data Protection (Designation, Tasks and Position of Data Protection Officers) Regulations 2026, which commence on 1 January 2027.
- [x] Confirm production Neon has RLS and FORCE RLS enabled on documents, revisions and jobs, with owner-scope policies for k2x_app.
- [ ] Run an actual SQL policy test with the restricted k2x_app login: own-account reads succeed; another account and missing context return zero rows; cross-account writes are denied.
- [ ] Switch the Render runtime from neondb_owner (BYPASSRLS) to k2x_app and set K2X_SKIP_SCHEMA_INIT=true.
- [ ] Verify per-user document/revision/job isolation end-to-end against two real authenticated accounts after the Render role switch.
- [ ] Verify database role scope, backup access, retention and deletion; owner filters in application code are not database RLS.
- [ ] Add provider-level rate limits/WAF and test oversized request and abuse scenarios.
- [ ] Test account deletion across Neon, Supabase, logs and backups.
- [ ] Verify public Terms/Privacy/Third-Party pages match the deployed service.
- [ ] Obtain qualified Mauritius legal/data-protection review and record the exact release commit and approvals.

**Do not mark this checklist complete merely because the documents exist or the code builds.**
