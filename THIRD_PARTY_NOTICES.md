# Third-Party Software and Model Notices — K2-X

**Review date:** 8 December 2026

K2-X contains proprietary original materials and third-party components. The proprietary notice does not override third-party licences.

## npm dependency inventory

The committed `package-lock.json` contains **141 package instances**. **140** declare a licence field. One transitive dependency, `png-js@1.1.0` (via PDFKit), has no declared licence field.

The npm package metadata does not declare a licence. The exact upstream source commit `fe53c2d25545e941a6f706cba30ed13c0991d1a1` contains `package.json` identifying `png-js@1.1.0` and includes an MIT `LICENSE` file (Git blob `f39665ad80ef87d7446c72699c491b65b9de9564`). The package manifest's `files` allowlist includes `LICENSE`; the lockfile also pins the npm tarball URL and SHA-512 integrity. This is exact-version upstream source evidence, not a separate npm provenance attestation. The generated notice inventory records the MIT text as an upstream copy with evidence. Do not overstate this as an npm publisher licence declaration.

Seven other dependencies whose npm archives omit a licence file have fallback notices under `licenses/fallback/`: `brotli@1.3.3`, `cookie-signature@1.0.7`, `dfa@1.2.0`, `fontkit@2.0.4`, `isarray@1.0.0`, `pg-types@2.2.0` and `pgpass@1.0.5`. Their evidence records must be revisited when the lockfile changes. A fallback notice is not automatically a permission grant.

The generated notice register is based on the installed package tree and is deduplicated by exact package name/version. Its count is therefore not the same as the 141 lockfile package-instance count. Run:

```bash
npm ci
npm run licenses
npm run licenses:check
npm run licenses:release-check
```

The checker validates that each unique installed package/version has a generated notice record and that unresolved provenance evidence remains visible. The strict legal release gate separately blocks incomplete model/runtime evidence.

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
| Lite | SmolLM2-360M-Instruct-q4f32_1-MLC | SmolLM2 family Apache-2.0 | Revision pinned to `1e6b2ca3684e2bc8a6d39eb36e8d6cd51eb12bda`; complete per-file SHA-256 manifest recorded; conversion provenance and exact artifact licence review pending |
| Standard | SmolLM2-1.7B-Instruct-q4f16_1-MLC | SmolLM2 family Apache-2.0 | Revision pinned to `84f57f8580a9d8d623266b600ad4273bb9fd84c1`; complete per-file SHA-256 manifest recorded; conversion provenance and exact artifact licence review pending |
| Pro | Llama-3.1-8B-Instruct-q4f16_1-MLC | Meta Llama 3.1 Community License | Revision pinned to `ac109a0e5f6dc3c2f4fbe02c20192f9f4665900d`; complete per-file SHA-256 manifest recorded; conversion provenance, artifact licence and operator terms review pending |

The exact MLC repositories are listed in `licenses/model-provenance.json`. The browser loader now resolves each model against the immutable commit recorded there rather than the moving `main` branch. The WebLLM runtime source is pinned to upstream tag `v0.2.89` commit `df83db6cb05bd78daf0cb1afd8c5da550c4a7c6e`. The complete immutable-revision file lists, per-file SHA-256 values and aggregate manifest hashes are recorded in `licenses/runtime-asset-hashes.json` and referenced by `licenses/model-provenance.json`. The three compiled model-library WASM files are pinned to binary-mlc-llm-libs commit `5b7251f3bdce957be2a7bf73a6f6c560d9874df4` and hashed. Conversion/build provenance and an authoritative licence/NOTICE determination for the converted model artifacts and compiled libraries remain pending.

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
