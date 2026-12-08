# Third-Party Software and Model Notices — K2-X

**Review date:** 8 December 2026

This repository contains proprietary original materials and third-party dependencies. The proprietary notice does not override third-party licences.

## npm dependency inventory

The committed `package-lock.json` contains 141 package instances. In that lockfile, 140 package records include a declared `license` field. One dependency record has no declared licence field:

| Package | Version | Parent / role | Status |
|---|---:|---|---|
| png-js | 1.1.0 | Transitive dependency of PDFKit 0.17.2 | **UNRESOLVED — no licence field in the lockfile** |

Do not assume that `png-js@1.1.0` is MIT solely because other versions, similar packages, downstream registries or a package's current README appear to use MIT text. Verify the exact 1.1.0 source archive and upstream rights-holder evidence, or replace/remove the dependency. The release metadata check intentionally fails while this entry is unresolved:

```bash
npm ci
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

## WebLLM and model materials

The browser-side WebLLM runtime and any selected model weights are separate intellectual-property items. The model selection, exact model ID, source host, version, hash, use restrictions, redistribution permission and any acceptable-use policy must be checked independently. Do not assume a permissive JavaScript package licence grants rights to use or redistribute every model hosted by a model provider.

K2-X may also use Cloudflare Workers AI, Gemini or Groq depending on configuration. These are hosted services; their API terms, model terms, pricing/quotas and privacy policies apply to the configured use. The current project has no user fee, but the infrastructure/model provider may charge the operator.

## Pinned browser AI runtime and selectable model tiers

The checked K2-X source pins the browser runtime import to `@mlc-ai/web-llm@0.2.89`. The WebLLM runtime is licensed under Apache-2.0. Its licence covers the runtime code, not automatically every model weight or quantised model downloaded by that runtime. Retain the exact runtime licence/NOTICE in any distributed build that includes the runtime.

K2-X currently exposes these three model IDs in `public/local-ai.js`:

| K2-X tier | Model ID | Upstream/base model | Licence status and conditions |
|---|---|---|---|
| Lite | `SmolLM2-360M-Instruct-q4f32_1-MLC` | HuggingFaceTB SmolLM2-360M-Instruct, distributed as an MLC quantised model | Base model is Apache-2.0; verify the MLC model card, repository revision and all files at the exact download revision. |
| Standard | `SmolLM2-1.7B-Instruct-q4f16_1-MLC` | HuggingFaceTB SmolLM2-1.7B-Instruct, distributed as an MLC quantised model | Base model is Apache-2.0; verify the MLC model card, repository revision and all files at the exact download revision. |
| Pro | `Llama-3.1-8B-Instruct-q4f16_1-MLC` | Meta Llama 3.1 8B Instruct, distributed as an MLC quantised model | **Meta Llama 3.1 Community License**, not MIT or Apache-2.0. The applicable Meta licence and Acceptable Use Policy must be followed. |

The browser downloads model files from the MLC model repositories at Hugging Face when the user activates a tier. The model weights are not stored in this Git repository. The application currently pins the WebLLM runtime version but does not pin every model download to a recorded commit SHA or file hash in this repository. That provenance gap remains a release task: capture the exact upstream revision, manifest, file hashes and licence/notice files for the model revisions the application actually downloads.

### Meta Llama obligations for the Pro tier

Because the product offers a Meta Llama 3.1 model, the operator must review and comply with Meta's actual Llama 3.1 Community License and Acceptable Use Policy before making the Pro model available. Among other conditions, the licence requires a prominent **“Built with Llama”** notice on the related website, user interface, product documentation or other relevant materials when distributing or making available Llama materials or a product/service containing them. The application model selector now displays this attribution.

If the operator distributes copies of Llama model materials, the licence also requires the agreement and specified attribution notice to accompany the distribution. K2-X currently downloads quantised model files from MLC/Hugging Face rather than storing those weight files in this Git repository; verify the applicable terms for that hosting/download arrangement and do not rehost or redistribute Llama weights without satisfying the licence conditions. The required attribution text for a distribution notice is:

> Llama 3.1 is licensed under the Llama 3.1 Community License, Copyright © Meta Platforms, Inc. All Rights Reserved.

Official sources:
- [WebLLM source and Apache-2.0 licence](https://github.com/mlc-ai/web-llm)
- [SmolLM2 360M model card](https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct)
- [SmolLM2 1.7B model card](https://huggingface.co/HuggingFaceTB/SmolLM2-1.7B-Instruct)
- [MLC SmolLM2 360M quantised model](https://huggingface.co/mlc-ai/SmolLM2-360M-Instruct-q4f32_1-MLC)
- [MLC SmolLM2 1.7B quantised model](https://huggingface.co/mlc-ai/SmolLM2-1.7B-Instruct-q4f16_1-MLC)
- [MLC Llama 3.1 8B quantised model](https://huggingface.co/mlc-ai/Llama-3.1-8B-Instruct-q4f16_1-MLC)
- [Meta Llama 3.1 Community License and Acceptable Use Policy](https://llama.meta.com/llama3_1/use-policy)

### Hosted AI providers

The source defaults to Cloudflare Workers AI model `@cf/zai-org/glm-4.7-flash` when that connection is configured. Optional environment settings can configure Gemini (default model value in source: `gemini-3.8-flash`) or Groq (default model value in source: `openai/gpt-oss-120b`). These are hosted APIs; model and service terms apply to the configured provider. K2-X does not claim rights over those models and does not redistribute their hosted weights.

## Other external sources

K2-X may retrieve content from GitHub repositories when an authorised administrator imports them, and may query public research services identified in code (DuckDuckGo, Wikipedia, Crossref and OpenAlex) when online research is enabled. A source being public on the internet does not automatically mean all text, images or repository contents can be republished or used without restrictions. Check source licences and respect access restrictions.

## Required release actions

1. Resolve or remove `png-js@1.1.0` and rerun `npm run licenses:check`.
2. Generate a complete third-party notice bundle from the exact npm install tree, including every transitive package's actual licence text.
3. Record the exact WebLLM runtime version and every model ID, source URL, hash and applicable licence/terms.
4. Verify redistribution/hosting terms for each model; obtain written rights-holder permission where required.
5. Retain all required licence/NOTICE text in the distributed build.
6. Re-run all checks after every dependency, model or provider change.

## Permissions

No new individual third-party permission has been obtained by this repository update. Where an exact asset/model has no adequate licence for the intended use, do not distribute or use it until the rights holder has granted written permission or the asset is replaced with a properly licensed alternative.
