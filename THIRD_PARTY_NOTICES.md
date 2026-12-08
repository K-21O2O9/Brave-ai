# Third-Party Software and Model Notices — K2-X

**Review date:** 8 December 2026

K2-X contains proprietary original materials and third-party components. The proprietary notice does not override third-party licences.

## npm dependency inventory

The committed `package-lock.json` contains **141 package instances**. **140** declare a licence field. One transitive dependency, `png-js@1.1.0` (via PDFKit), has no declared licence field.

A fallback MIT text is retained, but its source evidence is **provisional**: the exact 1.1.0 npm archive or immutable upstream tag has not been verified. The npm package's current metadata does not provide a licence grant, and the current upstream project licence alone does not prove the contents/terms of the historical 1.1.0 archive. The strict legal release gate fails while this provisional record remains; the dependency inventory check reports it separately. Resolve this by obtaining authoritative exact-artifact evidence or removing/replacing the dependency; do not mark it cleared based only on a package-name match.

Seven other dependencies whose npm archives omit a licence file have fallback notices under `licenses/fallback/`: `brotli@1.3.3`, `cookie-signature@1.0.7`, `dfa@1.2.0`, `fontkit@2.0.4`, `isarray@1.0.0`, `pg-types@2.2.0` and `pgpass@1.0.5`. Their evidence records must be revisited when the lockfile changes. A fallback notice is not automatically a permission grant.

The generated notice register is based on the installed package tree and is deduplicated by exact package name/version. Its count is therefore not the same as the 141 lockfile package-instance count. Run:

```bash
npm ci
npm run licenses
npm run licenses:check
npm run licenses:release-check
```

The checker validates that each unique installed package/version has a published notice file, that missing metadata has a fallback record, and that provisional evidence blocks the dependency gate.

## Direct runtime dependencies

The current direct runtime dependencies are read from `package.json` and the lockfile:

| Package | Locked version | Declared licence |
|---|---:|---|
| docx | 9.16.2 | MIT |
| express | 4.22.3 | MIT |
| mammoth | 1.13.1 | BSD-2-Clause |
| pdf-parse | 2.4.5 | Apache-2.0 |
| pdfkit | 0.17.2 | MIT |
| pg | 8.23.1 | MIT |

Re-check exact versions and licence texts after every dependency update.

## Browser AI runtime and model tiers

The browser code imports `@mlc-ai/web-llm@0.2.89` from esm.run. Its runtime licence is Apache-2.0. This covers the runtime library, not automatically every model weight or conversion bundle.

| Tier | Model | Base-model terms | Exact MLC artifact status |
|---|---|---|---|
| Lite | SmolLM2-360M-Instruct-q4f32_1-MLC | SmolLM2 family Apache-2.0 | **Pending exact revision, manifest, conversion provenance and artifact licence verification** |
| Standard | SmolLM2-1.7B-Instruct-q4f16_1-MLC | SmolLM2 family Apache-2.0 | **Pending exact revision, manifest, conversion provenance and artifact licence verification** |
| Pro | Llama-3.1-8B-Instruct-q4f16_1-MLC | Meta Llama 3.1 Community License | **Pending exact revision, manifest, conversion provenance and operator terms review** |

The exact MLC repositories are listed in `licenses/model-provenance.json`. Their current Hugging Face pages identify them as MLC/WebLLM model artifacts, but the repository currently uses model IDs without recording immutable commit revisions or file hashes. A mutable `main` reference is not a reproducible licence/provenance record.

Do not rehost or redistribute model weights until the exact artifact revision, model-card terms, conversion provenance, required notices and redistribution conditions have been verified. For Llama, the operator must review the complete Meta Llama 3.1 Community License and Acceptable Use Policy and satisfy applicable attribution/redistribution requirements.

## Hosted providers and external sources

Depending on deployment configuration, K2-X may call Cloudflare Workers AI, Gemini or Groq. These are hosted services; provider/model terms, quotas, pricing and privacy terms apply. K2-X does not redistribute their hosted weights. Confirm the production configuration and user-facing disclosures.

K2-X may retrieve GitHub repository content and query DuckDuckGo, Wikipedia, Crossref and OpenAlex when online research is enabled. Public availability does not itself grant a right to republish third-party text, images or code.

## Other required notices

- Retain required MIT, BSD, Apache and other licence/copyright notices with distributed builds.
- Review the seven fallback notices and provenance records against exact locked versions.
- Review every CDN/runtime-loaded dependency and its exact version.
- Keep the Meta Llama attribution visible wherever the relevant tier is offered, as applicable under the governing terms.
- Do not describe third-party software, model weights, fonts or content as owned by K210209 Studios.
- No new individual rights-holder permission is claimed to have been obtained.

## Scope

This register is an evidence and compliance aid, not legal advice, a legal opinion, or a certification of ownership or permission. The release checklist remains **NOT CLEARED** until all evidence, operator approvals and jurisdiction-specific reviews are complete.
