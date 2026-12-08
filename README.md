# K2-X AI · Document Intelligence

K2-X is a document-production and document-editing system by K210209♤ Studios. Its primary output is the finished document: the conversational knowledge-query tool is secondary.

**Runtime:** Node.js 20+ · **Hosting:** Render · **Database:** Neon PostgreSQL · **Primary AI:** WebLLM in the user's browser (WebGPU)

## Core capabilities

### Document creation
- Multi-stage production: plan the structure, draft sections in batches, then run an editorial review.
- Content validation before completion: the draft must discuss the requested subject, carry a real subject title, use document prose (not the brief or prompt text), and satisfy explicit parameters such as lists, tables, headings, paragraph counts and a requested title.
- A prompt-echo draft is rejected even when it happens to match the requested word count exactly; K2-X regenerates it from a clean instruction instead of exporting it.
- A guarded final polish pass is applied only when it keeps the exact word count and still passes every content and parameter check.
- Concise, standard, detailed and comprehensive depth settings.
- Audience- and document-type-aware writing for reports, research papers, technical documentation, essays, business plans, case studies, manuals, study notes, proposals and more.
- Uses relevant excerpts from connected K2-X knowledge where the topic matches.
- Stores each generated document in the persistent document library.

### Document editing
- Import text-based PDF, DOCX, TXT, Markdown, CSV, JSON, HTML, XML and other supported text files.
- Edit, proofread, correct, simplify, expand or refine documents.
- Target a named section or section number where it can be identified; otherwise apply the requested instruction across document sections.
- Before/after comparison and section-level accept/reject controls.
- Every AI edit and manual save creates a revision snapshot. Previous versions can be restored.

**Import fidelity:** PDF and DOCX imports extract text for editing. They do not recreate the original page layout, embedded images, charts, tables or exact typography. Scanned/image-only PDFs need OCR; OCR is not currently included. The editor preserves extracted content and meaning as far as possible, not pixel-identical formatting.

### Document output
- Branded PDF with heading hierarchy, paragraph layout, lists, quotations, metadata, footer branding and page numbers.
- DOCX export for Microsoft Word-compatible editing.
- Markdown and plain-text export.
- All document formats share the same editable Markdown/text source.

### Knowledge and learning
- Hybrid BM25 retrieval with phrase matching, aliases, trust weights and feedback lessons.
- Persistent Neon knowledge library and user-approved learning.
- Import public or private GitHub repositories.
- Source excerpts are included only when relevant; unrelated repository files are ignored.
- The browser-local model can request research from public web and scholarly indexes (DuckDuckGo web results/instant answers, Wikipedia, Crossref and OpenAlex). Retrieved excerpts and source URLs are passed into the local model; the model does not browse autonomously.
- The editorial review is not independent fact-checking. Search coverage and source availability vary; users should verify important claims against primary sources.

## Run locally

Node.js 20 or newer is required.

```bash
npm install
cp .env.example .env
npm start
```

Set `DATABASE_URL` to your **pooled Neon PostgreSQL connection string**. For local development, K2-X can create its schema on startup. Production must apply the reviewed migration in `migrations/20261208_k2x_document_row_security.sql`, use the restricted `k2x_app` role (NOBYPASSRLS), and set `K2X_SKIP_SCHEMA_INIT=true`. The migration enforces owner-scoped row-level security for documents, revisions and jobs. Never run production with the `neondb_owner` role.

## Optional server-side Cloudflare Workers AI provider

K2-X can use Cloudflare Workers AI through its OpenAI-compatible Chat Completions REST endpoint. This provider is used by the server-side AI/document engine (src/ai.js and src/document-engine.js); the browser Workspace's WebLLM path remains unchanged. Cloudflare credentials stay on the Render server and are never sent to the browser.

Configure these private Render environment variables:

| Variable | Purpose |
|---|---|
| CLOUDFLARE_ACCOUNT_ID | Cloudflare account ID |
| CLOUDFLARE_API_TOKEN | API token with Workers AI Read and Edit permissions |
| CLOUDFLARE_AI_MODEL | Optional model ID; default @cf/zai-org/glm-4.7-flash |
| AI_PROVIDER | cloudflare, gemini, groq, or auto; default auto tries Cloudflare first when configured |
| AI_REQUEST_TIMEOUT_MS | Per-request timeout; default 90,000 ms |

Cloudflare is attempted first in automatic mode when both Cloudflare credentials are present. If a request fails, the existing Gemini/Groq fallback providers are tried when configured. If Cloudflare is the only configured provider, its error is returned to the document job. Model availability and account quotas are controlled by Cloudflare; this integration does not guarantee 50 documents/day or a 5–20 minute completion time. Check current model availability and pricing before changing the model.

The browser-local WebLLM model selection, worker, cache, Kill AI control, research flow and existing document validation/export pipeline are not replaced by this optional provider.
## Choosing the AI connection

The Workspace lets each user choose the inference location:

| Connection | Model | Where generation runs |
|---|---|---|
| This device | Lite, Standard or Pro WebLLM model | In the user's browser on the device's WebGPU hardware |
| Cloudflare | Configured Cloudflare Workers AI model; default `@cf/zai-org/glm-4.7-flash` | On Cloudflare through the K2-X Render server |

The selected connection controls document creation, editing, analysis and comparison. In **This device** mode, a local model must be loaded and activated; K2-X does not silently switch to a server provider when local inference is unavailable or fails. In **Cloudflare** mode, the server receives an explicit provider choice and calls Cloudflare only; a Cloudflare error is shown instead of silently switching to Gemini or Groq. Cloudflare credentials remain on Render.

The local model tier selector is separate from the connection selector. Changing the connection to Cloudflare releases the active WebLLM worker and its GPU allocations. Changing back to This device requires the user to activate the selected local model again. The selection is remembered in that browser's local storage.

## Deploy on Render

1. Connect this GitHub repository to a Render Web Service or use the included Blueprint.
2. Build command: `npm ci`; start command: `npm start`.
3. Configure these private environment variables:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Neon pooled connection string |
| `K2X_ACCESS_KEY` | Private instance lock |
| `K2X_AUTO_SEED` | Seed initial reference data; default `true` |
| `K2X_AUTO_IMPORT_DOCU` | Import Docu-Blend Studio knowledge on first boot; default enabled |
| `K2X_SKIP_SCHEMA_INIT` | Set to `true` in production when using the restricted Neon runtime role; schema changes must be applied via migrations |

The current browser Workspace does not require Gemini or Groq API keys for document creation, editing, analysis or comparison. `DATABASE_URL` is still used for the optional hosted document library, and `K2X_ACCESS_KEY` still protects that service. Legacy server-side AI endpoints remain in the codebase for backward compatibility; their Gemini/Groq keys are optional and are not used by the main local document workflow. Never commit API keys or database credentials to GitHub.

## Document APIs

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Service and AI status |
| GET | `/api/documents` | List saved documents |
| POST | `/api/documents/generate` | Queue multi-stage document generation (202 + job ID) |
| POST | `/api/documents/import` | Import and extract a document |
| POST | `/api/document/edit` | Queue AI document editing (202 + job ID) |
| GET | `/api/jobs/:id` | Poll operation progress and retrieve its result |
| GET | `/api/documents/:id` | Read a saved document |
| PATCH | `/api/documents/:id` | Save edits and create a revision |
| GET | `/api/documents/:id/revisions` | List prior revisions |
| POST | `/api/documents/:id/restore/:revisionId` | Restore a prior version |
| DELETE | `/api/documents/:id` | Delete document and history |
| POST | `/api/document/export/:format` | Export as PDF, DOCX, Markdown or TXT |
| POST | `/api/ask` | Focused knowledge query; legacy document creation is also supported |
| GET/POST | `/api/knowledge` | Search or add reference documents |
| POST | `/api/github/import` | Index a GitHub repository |
| GET | `/api/export` | Download a JSON knowledge backup |

When `K2X_ACCESS_KEY` is set, authenticated requests must send it in the `x-k2-x-key` header.

## Testing

Run the deterministic intent and PDF tests with:

```bash
npm test
```

The deterministic suite also covers content quality: prompt-echo rejection, subject coverage, prompt-derived or unrelated titles, explicit list/table/title parameters, the exact reported 50-word failure, guarded final polish, PDF/DOCX URL fidelity and table rendering.

The database smoke test is skipped unless `TEST_DATABASE_URL` points to a separate disposable Neon test branch. Never use the production database for smoke tests.

## Accuracy and limitations

K2-X can generate extensive drafts, organise and revise extracted text, and retrieve information stored in its connected knowledge base. Prompt construction now caps and deduplicates retrieved excerpts and recent history to reduce avoidable input-token use across ordinary answers and multi-stage document generation. It does not train or fine-tune Gemini/Groq weights; its persistent learning consists of approved knowledge, aliases and feedback stored in Neon. The built-in review checks editorial qualities and internal consistency, not independent factual truth. No live web search, OCR, scanned-page understanding or exact-layout PDF/DOCX round-tripping is currently included.


## Browser-based local AI (primary document engine)

The Workspace's Create, Edit and document-analysis actions use the selected WebLLM model directly in the user's browser. Model files are downloaded from the WebLLM model repository into that browser's origin-scoped cache when the user activates a tier; model weights are not stored in this Git repository or on the Render server.

- Lite: SmolLM2-360M-Instruct-q4f32_1-MLC (catalogue GPU-memory estimate: 579.61 MB).
- Standard: SmolLM2-1.7B-Instruct-q4f16_1-MLC (1,774.19 MB; requires WebGPU shader-f16).
- Pro: Llama-3.1-8B-Instruct-q4f16_1-MLC (5,001 MB).

These are WebLLM catalogue GPU-memory estimates, not total-device RAM guarantees. Browser, operating-system, WebGPU and context memory add overhead. Pro is not intended for low-memory phones. The model is loaded on demand, one tier at a time, in a Web Worker. Downloaded files are cached per browser/device and may be removed by the browser's storage management.

The local model plans and writes documents, revises text, analyses and compares documents, and synthesises retrieved online research. Inference stays in the browser. Choosing Save to library uploads the document text to the existing K2-X server/database; exporting downloads the result. The main Workspace does not call Gemini or Groq.

The local engine requires HTTPS and a browser/device with compatible WebGPU support. The Standard tier additionally requires shader-f16. Verify real device RAM use and performance on target Android devices before advertising a tier as compatible.


### Model-cache persistence and device boundaries

K2-X requests persistent browser storage and uses WebLLM's origin-scoped Cache API backend. On the same browser profile and K2-X origin, the model should be reused after reloads and future visits without a full re-download. The browser may deny persistent storage or the user may clear site data.

A device ID cannot grant one browser access to another browser's private cache. Chrome, Firefox, Edge and other browser profiles keep separate origin storage. Cross-browser reuse requires transferring the model files through a user-controlled mechanism or downloading them again; K2-X does not fingerprint devices to bypass browser storage isolation.

### Online research path

The local model does not make network requests itself. K2-X's server retrieves query-specific source records from public search and scholarly services, then sends titles, excerpts and source URLs to the local model. Document generation and reasoning remain local. The source mix can include DuckDuckGo search results, Wikipedia, Crossref and OpenAlex. This has no Gemini/Groq API key requirement, but public services can rate-limit requests or return incomplete results.


### Local document imports

PDF.js extracts selectable PDF text and Mammoth extracts DOCX text inside the browser. TXT, Markdown, CSV, JSON and HTML are read locally. Opening a file does not upload it to the K2-X server. The browser-local model receives the extracted text directly. Saving to the library is an explicit upload action. Scanned/image-only PDFs still require OCR, which is not included.


### Emergency stop

The Workspace provides a **Kill AI** control beside the model controls and the document-generation form. It aborts an active research request, model-generation stream, or PDF export; terminates the WebLLM worker to release WebGPU memory; and deactivates the loaded model. It does not delete the cached model files or the document draft already in the editor.


## Licensing and third-party notices

K2-X's consolidated third-party licence inventory, model terms, coverage tracker and AI user guide are maintained in the [Docu Blend Studio shared licence archive](https://github.com/K-21O2O9/Docu-Blend-Studio/tree/main/licenses/K2-X). This is a documentation-only index; the K2-X source and application code are unchanged by that archive update. Review the coverage tracker before redistributing dependencies or model assets.


## Public-service model and legal notices

As at 8 December 2026, K2-X is intended to be free to use with no subscriptions, paid features or advertising. This describes the current model and is not a promise of perpetual operation, unlimited storage or permanent availability.

Public notices are available in the deployed application:
- [Shared Studio Terms](/terms.html) — Version 2026-12-08-v2
- [K2-X Privacy Policy](/privacy.html) — Version 2026-12-08-v1
- [K2-X Third-Party Notices](/third-party-notices.html)
- [Security Policy](SECURITY.md)
- [K2-X public release checklist](LEGAL_RELEASE_CHECKLIST.md)
- [Copyright and ownership record](COPYRIGHT.md)

### Data-flow summary

K2-X verifies Studio accounts through Supabase Auth and the Studio authorisation service. User documents and revisions are stored in Neon PostgreSQL; document operations in application code are scoped to the verified account ID. The primary WebLLM workflow is intended to run in the browser. Optional/legacy server AI providers may send prompts and document text to Cloudflare Workers AI, Gemini or Groq depending on configuration. Online research sends queries to public research/search services. Read the Privacy Policy before submitting confidential information.

This source-level description does not establish production database permissions, backups, retention or actual provider configuration. K2-X application-level owner filters are not proof that database row-level security is enabled.

### Dependency licence gate

The committed lockfile contains 141 package instances. One transitive dependency, `png-js@1.1.0`, has no declared licence field in the lockfile. Run:

```bash
npm ci
npm run licenses:check
```

The check intentionally fails until the exact-version licence is authoritatively verified or the dependency is replaced/removed. Do not guess a licence. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).


## Legal and release documentation

- [K2-X Terms](public/terms.html)
- [K2-X Privacy Policy](public/privacy.html)
- [Third-party software and model notices](public/third-party-notices.html)
- [Security reporting policy](SECURITY.md)
- [Copyright and ownership record](COPYRIGHT.md)
- [Public release checklist](LEGAL_RELEASE_CHECKLIST.md)
- [Outstanding release blockers](RELEASE_BLOCKERS.md)
- [Account-data deletion and deployment order](ACCOUNT_DELETION.md)
- [Identity service legal notices](identity-service/)

The legal documents are working notices, not legal clearance or proof of ownership. K2-X is currently intended to be free with no user fees, subscriptions, paid features or advertising. The operator must verify the live provider configuration and obtain the required Mauritius data-protection/legal guidance before unrestricted public release.

Trademark availability has not been verified. See [TRADEMARK_CLEARANCE.md](TRADEMARK_CLEARANCE.md) before adopting or registering the K2-X and Studio marks.

Mauritius data-protection readiness: [DATA_PROTECTION_MAURITIUS.md](DATA_PROTECTION_MAURITIUS.md).


### On-device model licences and Meta attribution

The pinned browser runtime is @mlc-ai/web-llm@0.2.89 (Apache-2.0). The selectable models are SmolLM2 360M and 1.7B MLC quantisations (based on Apache-2.0 HuggingFaceTB models), and Llama 3.1 8B MLC quantisation (Meta Llama 3.1 Community License). The Pro tier displays the required “Built with Llama” attribution in the model selector and footer. Exact upstream model revisions, manifests and file hashes still need to be recorded. Model weights are downloaded to the user's browser and are not kept in this repository. See THIRD_PARTY_NOTICES.md and licenses/MODEL-LICENSES.md.
