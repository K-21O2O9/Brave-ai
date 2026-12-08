# K2-X public release checklist

**Release status on 8 December 2026: NOT CLEARED for unrestricted public production use.**

- [ ] Confirm the operator's actual legal identity, capacity and authority to operate/contract, with parent/guardian and qualified Mauritius counsel.
- [ ] Confirm who owns each original source file, UI, logo, text and brand asset; record contributor assignments/licences.
- [ ] Search trademark registries in Mauritius and intended markets for K2-X, Docu Blend Studio, K210209 Studios and logos.
- [ ] Resolve or replace `png-js@1.1.0`; make `npm run licenses:check` pass using authoritative evidence.
- [ ] Collect and read every exact third-party package licence text.
- [ ] Verify WebLLM runtime and model IDs, model hashes, origin, terms and redistribution/use permission.\n- [ ] Capture exact MLC Hugging Face model revisions, manifests and file hashes for all three tiers.\n- [ ] Confirm the Lite and Standard SmolLM2 Apache-2.0 notices for exact quantised assets.\n- [ ] Review Meta Llama 3.1 Community License and Acceptable Use Policy for the Pro tier; verify the “Built with Llama” UI notice remains prominent and include required agreement/attribution in any Llama-material distribution.
- [ ] Verify actual configured Cloudflare/Gemini/Groq endpoints and cloud AI disclosures.
- [ ] Verify GitHub repository import permission and public research-service use.
- [ ] Map personal-data flows, logs, retention, Neon backups, Supabase identity records and external transfers.
- [ ] Ask the Mauritius Data Protection Office whether registration as controller, processor or both is required for the actual operation.
- [ ] Ask about DPO requirements under the Data Protection (Designation, Tasks and Position of Data Protection Officers) Regulations 2026, which commence on 1 January 2027.
- [ ] Verify per-user document/revision/job isolation against two real test accounts.
- [ ] Verify database role scope, backup access, retention and deletion; owner filters in application code are not database RLS.
- [ ] Add provider-level rate limits/WAF and test oversized request and abuse scenarios.
- [ ] Test account deletion across Neon, Supabase, logs and backups.
- [ ] Verify public Terms/Privacy/Third-Party pages match the deployed service.
- [ ] Obtain qualified Mauritius legal/data-protection review and record the exact release commit and approvals.

**Do not mark this checklist complete merely because the documents exist or the code builds.**
