# Docu Blend Studio and K2-X — Privacy Policy

**Effective date:** 8 December 2026  
**Version:** 2026-12-08-v2  
**Privacy contact:** k210209.studios@gmail.com  
**Public project name:** K210209 Studios

This Policy describes how the current Docu Blend Studio and K2-X applications and their shared account/cloud-library features may process personal data. The actual data flow depends on the app, feature and deployment configuration. This is a working transparency notice; the operator must verify it against production logs, provider settings and the live network trace before public launch.

## 1. Operator and contact

The apps are operated under the public project name K210209 Studios by an individual creator. The project name is not, by itself, a registered legal entity or proof of the operator's natural-person legal identity. Contact **k210209.studios@gmail.com** for privacy requests. Any additional operator identity/address disclosure required by law must be confirmed and published before public launch.

## 2. Categories of information

Depending on your use, the Service may process:
- **Account data:** email address, internal account/user identifier, account status, authentication/session information and security events.
- **Terms records:** account ID, accepted Terms version, time and source of acceptance.
- **Cloud-library metadata:** file name, content type, file size, application ID, upload/expiry timestamps, object path and folder ID.
- **Cloud file contents:** documents, scans, images, spreadsheets, presentations and other files you choose to upload.
- **K2-X document data:** document title, content, format, source name, revisions, generation-job status/progress, knowledge records and related feedback or history saved in K2-X.
- **AI and research inputs:** prompts, instructions, selected document text, extracted text, research queries and relevant source excerpts when you choose AI, editing, analysis or research features.
- **Technical data:** IP address, timestamp, requested path, browser/device details, response status, diagnostics, security and hosting logs as collected by the providers.
- **Administration data:** quotas, storage usage, account status and limited administrative/audit records used to operate and protect the Service.

Do not include passwords or private access keys in support requests. The Service does not need a human-readable copy of your account password.

## 3. Service providers and where information is used

The current source identifies the following provider categories. Which are contacted depends on the specific app and feature; the live deployment environment must be checked to confirm which optional providers are actually enabled.

| Provider / service | Purpose and information that may be processed |
| --- | --- |
| **Render** | Hosts the application servers; may process request metadata, diagnostics and operational logs. |
| **Supabase Auth and Studio API** | Authenticates users and verifies sessions; supports account metadata, terms acceptance, folders, quotas, file metadata and Studio administrative functions. |
| **Backblaze B2** | Stores the binary objects for the shared cloud-file library. File names/object paths and object contents are sent to the storage service when cloud features are used. |
| **Neon PostgreSQL** | K2-X server database for user-owned documents, document revisions/jobs and knowledge/retrieval records. This is separate from the shared Studio account authentication and file-storage services. |
| **Browser-local WebLLM** | When selected and supported, document inference runs in the user's browser. Model files are downloaded from the model hosting/CDN location used by the configured WebLLM model. The browser still makes network requests to download/cache the model. |
| **Cloud AI providers** | If enabled and selected, prompts and any selected content/context may be transmitted to Cloudflare Workers AI, Gemini or Groq. Do not assume a cloud provider is disabled without checking the deployed environment. |
| **Research/search providers** | When K2-X research is used, the query is sent to the external providers used by the current implementation, including Wikipedia, Crossref, OpenAlex and DuckDuckGo. Retrieved excerpts and URLs may be passed to the selected AI model. |
| **Fonts and CDNs** | The application may request fonts and browser libraries from Google Fonts and configured CDN hosts such as jsDelivr, cdnjs or unpkg. Those hosts receive ordinary network request metadata. |
| **OCR language-data host** | When OCR language data is requested, a language identifier is used to fetch the corresponding public Tesseract language pack. |

Third-party providers process information under their own terms and privacy notices. Providers may process information outside Mauritius. The exact region, sub-processors, logs, backups and retention settings depend on the accounts and configuration controlled by the operator and must be confirmed before launch.

## 4. Local processing versus cloud processing

Many editing operations are designed to run in the browser, but this does not mean the whole application is offline or that all information stays on the device. The browser may contact the providers listed above for authentication, cloud files, fonts, CDN libraries, OCR language data, research or cloud AI.

In local WebLLM mode, model inference is performed on the device after model assets are downloaded. In cloud AI mode, the relevant prompt and content are sent to the selected provider. Review the provider's terms and privacy notice before submitting confidential, personal, regulated or third-party material.

## 5. Purposes and legal basis

Information may be used to create and secure accounts; provide file upload, storage, retrieval, organisation, editing, generation and export; maintain document history; provide AI/research responses requested by the user; enforce file quotas and expiry; record Terms acceptance; prevent abuse; diagnose faults; maintain service reliability; answer support requests; and meet legal obligations.

The operator must determine and document an appropriate lawful basis for each processing purpose under applicable data-protection law. This Policy does not decide that legal basis on the operator's behalf.

## 6. Sharing and disclosure

The operator does not offer advertisements, does not sell personal information, and does not use user documents to target advertising. Information may be shared with the service providers listed above only to provide, secure, maintain or improve the feature the user selected; with the user's direction; or where disclosure is required or permitted by law or necessary to protect users, rights or infrastructure.

Private cloud files are intended to be accessible only to the authenticated account owner and authorised service functions. This is a description of intended access control, not a certification of the deployed database or bucket configuration. Do not upload sensitive information until production permissions and access policies have been independently tested.

## 7. Retention and deletion

- Shared cloud files are scheduled for deletion after seven days. The cleanup worker must be running and provider versioning/backups must be reviewed; deletion from the active object listing may not immediately remove every retained copy.
- Folder records do not automatically expire.
- K2-X documents, revisions, jobs and knowledge records may remain in the Neon database until deleted by the user/operator or removed as part of an account-deletion process. The exact production retention and backup-purge periods must be confirmed.
- Account records, terms acceptance records and technical logs may be kept while needed for account operation, security, compliance, backups or dispute handling. Provider log retention is governed partly by provider settings and policies and is not represented here as a fixed period.

You may request access, correction or deletion by emailing **k210209.studios@gmail.com**. Identify the relevant account without sending passwords or access tokens. Requests will be verified before action. Deletion from an active system may not instantly erase provider backups or security records where retention is required or technically scheduled.

## 8. Security

The source includes authentication checks, per-account file paths and account-owned document records. These controls are intended to restrict access, but no online system is completely secure. Production database row-level security, storage bucket policy, object versioning, secrets, administrator access, logging and backup controls still require deployment-level verification. Keep devices secure and retain your own copies of important files.

## 9. Children and young users

The apps do not override age, consent or capacity rules in a user's country. Users under 18 should use account features only with parent/guardian permission and subject to local law. The operator must obtain separate advice about the operator's own capacity and obligations.

## 10. Your rights and complaints

Depending on the law that applies, you may have rights to access, correct or erase personal data, object to or restrict processing, withdraw consent where consent is the applicable basis, and complain to a data-protection authority. Contact **k210209.studios@gmail.com**. You may also contact the Mauritius Data Protection Office where appropriate.

## 11. Changes and contact

This Policy must be updated when providers, model settings, data flows, retention periods or account features change.

**Privacy contact:** k210209.studios@gmail.com  
**Project:** K210209 Studios  
**Effective date:** 8 December 2026  
**Version:** 2026-12-08-v2

This Policy is not a legal opinion. Before accepting public users, the operator must verify the actual data flows, identify controller/processor roles, confirm registration and DPO obligations, check international-transfer requirements, and obtain qualified Mauritius data-protection advice.
