# Third-Party Software and Model Notices — K2-X

**Review date:** 8 December 2026

This repository contains proprietary original materials and third-party dependencies. The proprietary notice does not override third-party licences.

## npm dependency inventory

The committed `package-lock.json` contains 141 package instances: 140 declare a `license` field and one (`png-js@1.1.0`) is covered by a documented exact-version fallback notice. The latest CI run generated a register for 131 unique installed package versions and reported **0 package versions requiring manual licence-file review**. Seven npm tarballs omit their own licence file even though the lockfile declares MIT: `brotli@1.3.3`, `cookie-signature@1.0.7`, `dfa@1.2.0`, `fontkit@2.0.4`, `isarray@1.0.0`, `pg-types@2.2.0` and `pgpass@1.0.5`. Their fallback licence texts and source/provenance records are stored under `licenses/fallback/`; review these exact-version records whenever dependencies change.

One dependency record has no declared licence field:

| Package | Version | Parent / role | Status |
|---|---:|---|---|
| png-js | 1.1.0 | Transitive dependency of PDFKit 0.17.2 | **PROVISIONAL — missing lockfile licence field; documented third-party fallback only** |

**Additional upstream evidence:** the retained fallback text matches the current upstream project LICENSE at https://github.com/foliojs/png.js/blob/master/LICENSE byte-for-byte (the current master package metadata reports version 3.1.0). That upstream MIT text names Devon Govett (2017), and an independent published third-party notice also lists png-js 1.1.0 as MIT. However, the exact 1.1.0 npm tarball or immutable source tag was not independently retrieved. This is project-level plus third-party exact-version evidence, not a complete exact-artifact provenance chain or direct permission from the rights holder. The CI metadata gate passes because the fallback is documented, but the legal release blocker remains open: verify the exact 1.1.0 source archive and its included licence text with authoritative upstream evidence, or replace/remove the dependency. Do not describe the package as rights-holder-cleared based only on this evidence. The gate checks that a documented fallback exists; it is not legal clearance:

```bash
npm ci
npm run licenses
npm run licenses:check
```

This is a guard for missing metadata, not a legal opinion. A declared SPDX string still needs review, and a licence text must be retained with the distributed product where required.

## Direct runtime dependencies recorded in the lockfile

| Package | Locked version | Declared licence |
|---|---:|---|
| docx | 9.16.2 | MIT |
| express | 4.22.3 | MIT |
| mammoth | 1.13.1 | BSD-2-Clause |
| pdf-parse | 2.4.5 | Apache-2.0 |
| pdfkit | 0.17.2 | MIT |
| pg | 8.23.1 | MIT |

These versions are read from the lockfile dated 8 December 2026 and must be refreshed after dependency changes.

## Verified upstream licence fallback

- **@napi-rs/canvas-linux-x64-gnu@0.1.80:** MIT. The exact upstream repository tag v0.1.80 provides the MIT licence file; the copied text is in licenses/fallback/canvas-linux-x64-gnu-0.1.80-LICENSE and the source tag/blob evidence is recorded in licenses/fallback/provenance.json. This is a licence grant for that package, not a permission for unrelated models or assets.

## WebLLM and model materials

The browser-side WebLLM runtime and any selected model weights are separate intellectual-property items. The model selection, exact model ID, source host, version, hash, use restrictions, redistribution permission and any acceptable-use policy must be checked independently. Do not assume a permissive JavaScript package licence grants rights to use or redistribute every model hosted by a model provider.

K2-X may also use Cloudflare Workers AI, Gemini or Groq depending on configuration. These are hosted services; their API terms, model terms, pricing/quotas and privacy policies apply to the configured use. The current project has no user fee, but the infrastructure/model provider may charge the operator.

## Other external sources

K2-X may retrieve content from GitHub repositories when an authorised administrator imports them, and may query public research services identified in code (DuckDuckGo, Wikipedia, Crossref and OpenAlex) when online research is enabled. A source being public on the internet does not automatically mean all text, images or repository contents can be republished or used without restrictions. Check source licences and respect access restrictions.

## Required release actions

1. Verify or replace `png-js@1.1.0`; the current fallback is third-party evidence, not a rights-holder grant.
2. Review the seven fallback MIT notices and provenance records against exact package versions.
3. Record the exact WebLLM runtime version and every model ID, source URL, hash and applicable licence/terms.
4. Verify redistribution/hosting terms for each model; obtain written rights-holder permission where required.
5. Retain all required licence/NOTICE text in the distributed build.
6. Re-run all checks after every dependency, model or provider change.

## Permissions

No new individual third-party permission has been obtained by this repository update. Where an exact asset/model has no adequate licence for the intended use, do not distribute or use it until the rights holder has granted written permission or the asset is replaced with a properly licensed alternative.
