# Privacy Policy — K2-X AI

**Effective date:** 8 December 2026  
**Version:** 2026-12-08-v1  
**Public operator attribution:** K210209 Studios  
**Contact:** k210209.studios@gmail.com

This notice describes the source-visible K2-X service architecture. Production configuration, exact provider regions, retention settings and provider contracts must be independently checked before treating it as a complete description.

## 1. Operator and contact

K2-X is published under the project attribution K210209 Studios and described by the operator as an independently operated project, not a registered company. The public handle does not replace legal identity disclosures required by law. Privacy requests: k210209.studios@gmail.com.

## 2. Account and identity information

K2-X verifies Studio account sessions using Supabase Auth and the Studio authorization service. The server obtains the user identifier from the verified identity; it does not rely on a client-supplied profile ID for document ownership. The service may process email address, account ID, session token, role/administrator status and authentication events.

An optional deployment-wide instance access key may also be enabled. The browser client stores that key in local storage and sends it in an HTTP header. The key is an additional instance gate, not a replacement for an authenticated Studio account. Do not share it.

## 3. Documents and database storage

K2-X stores generated/imported documents, titles, content, format, source names, revisions and operation-job metadata in **Neon PostgreSQL**. Document records and revisions are scoped in application queries to the verified account ID. The server uses a private Neon database connection string held in deployment environment variables.

K2-X documents do not inherit Docu Blend Studio's seven-day Backblaze cloud-file expiry. Users can delete individual documents using the application. Document revisions are linked to their document and are removed when the document row is deleted. Job metadata and other operational records may have separate retention; no fixed deletion period is promised here.

The database is accessed through the K2-X server. The database now has owner-scoped row-level security policies for documents, revisions and jobs. The production application must use the restricted k2x_app role for those policies to be enforced; the Render runtime role switch is still pending. Until deployment is complete, server-side owner checks remain the active protection. Production backups, access logs and region still require verification.

## 4. Knowledge and admin features

K2-X has knowledge, research, feedback, alias and message features. Some of these are administrator-only under the server route allowlist and may store imported repository excerpts, knowledge content, feedback, questions, aliases or message text in Neon. If an administrator imports a GitHub repository, K2-X contacts GitHub and may store extracted repository text as knowledge. Do not submit private repository content unless the account has permission to do so and the operator has authorised that use.

## 5. AI processing

K2-X supports browser-local WebLLM and server-side AI providers.

- **This device / WebLLM:** document generation and inference are designed to run in the user's browser. Model weights must be downloaded from a model host and may be cached by the browser/device.
- **Cloudflare connection:** when selected, K2-X's server sends prompts, instructions and relevant document content to Cloudflare Workers AI.
- **Automatic or legacy server integrations:** Gemini or Groq may be contacted if those providers are configured and a legacy/server AI endpoint is used. The effective provider depends on the deployed environment and the feature invoked.

Where cloud AI is used, the selected provider receives the text needed to process the request and applies its own terms, security, retention and privacy practices. Do not submit confidential or sensitive material unless you are authorised and have reviewed the provider's terms.

## 6. Research and external sources

When a user enables online research, the server sends the research subject/query to public search and research services. Source code identifies DuckDuckGo, Wikipedia, Crossref and OpenAlex. Returned excerpts and source URLs may be supplied to the selected model. Research results can be incomplete or inaccurate; users should verify important claims against primary sources.

## 7. Hosting and providers

Source/deployment documentation identifies Render (application hosting), Neon (document/knowledge database), Supabase (account authentication/verification), Cloudflare Workers AI (optional cloud inference), Gemini and Groq (optional/legacy AI providers), GitHub (repository import) and public research services. Model libraries and model files are retrieved from external model/CDN hosts. Actual providers may change with deployment settings.

Providers may process account information, request metadata, prompts, document text or repository excerpts depending on the feature. Processing may occur outside Mauritius. Exact processing regions, safeguards, contractual terms, logs and backups must be confirmed against the live provider accounts.

## 8. Purposes

Information is used to authenticate accounts, enforce access permissions, create/read/update/delete documents, retain revision history, run requested AI/research features, manage knowledge, prevent abuse, diagnose errors, maintain the service and respond to support or legal requests. The operator must document the applicable lawful basis for each purpose.

## 9. Retention and deletion

There is no seven-day automatic expiry for K2-X's Neon document library. Users can delete individual documents through the app. For account-wide closure, access, correction or deletion requests, contact k210209.studios@gmail.com from the registered account where possible. The operator must verify and coordinate any account-wide deletion across Neon records, shared Supabase identity records, logs, backups and providers. This notice does not claim that deleting the Studio authentication account automatically removes every K2-X database record.

Provider logs and backups may have provider-specific retention periods. No fixed period is represented here until the actual configurations are confirmed.

## 10. Security

K2-X source verifies Supabase Auth identities, checks the returned account identifier, restricts non-admin routes, and scopes document reads/writes/deletes and revisions to the authenticated owner ID. The server also applies no-store API responses and basic security headers in this release branch. These are source-code controls only. Rate limiting, database access, production secrets, backups, logging and the deployed service still require independent review.

## 11. User rights and younger users

Depending on applicable law, users may have rights to request access, correction, deletion, objection or restriction and to complain to a data-protection authority. Contact k210209.studios@gmail.com. K2-X does not override age, parental permission or legal-capacity rules in a user's country. Younger users should obtain parent/guardian permission and follow local rules.

## 12. Changes and status

This notice may change when features, model providers, data flows or legal requirements change. It is not a statement that the service has received any regulatory approval or registration.

**Public operator attribution:** K210209 Studios  
**Contact:** k210209.studios@gmail.com  
**Version:** 2026-12-08-v1

This is an operational privacy notice, not a legal opinion or proof of production configuration. Obtain Mauritius data-protection advice and verify actual deployment settings.
