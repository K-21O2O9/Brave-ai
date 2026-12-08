# K2-X Model and Runtime Licences

This file records the AI runtime and model tiers referenced by the K2-X source documentation. The model files are downloaded from upstream services at runtime and are not included in this repository.

## WebLLM runtime

- Version referenced by the browser module: `@mlc-ai/web-llm@0.2.89`
- Licence: Apache License 2.0
- Official repository: https://github.com/mlc-ai/web-llm
- Immutable source tag commit: `df83db6cb05bd78daf0cb1afd8c5da550c4a7c6e`
- Licence text: [Apache-2.0.txt](./Apache-2.0.txt)
- Official licence file: https://github.com/mlc-ai/web-llm/blob/v0.2.89/LICENSE

Apache-2.0 requires retaining copyright, patent, trademark and attribution notices as applicable, providing a copy of the licence with distributions, marking modified files, and reproducing any applicable NOTICE content. Read the complete licence; this short summary is not a substitute.

## Compiled WebLLM model libraries

WebLLM v0.2.89's pinned source config uses the `v0_2_87/base` model-library directory. K2-X now pins the compiled model-library files to immutable commit `5b7251f3bdce957be2a7bf73a6f6c560d9874df4` in [mlc-ai/binary-mlc-llm-libs](https://github.com/mlc-ai/binary-mlc-llm-libs), rather than relying on the mutable `main` branch.

| Tier | Compiled WASM file | SHA-256 |
| --- | --- | --- |
| Lite | `SmolLM2-360M-Instruct-q4f32_1_cs1k-webgpu.wasm` | `f7a7faecbf17327e66d5cef5a013eaec6ba667de929280078c87beed1a4eb868` |
| Standard | `SmolLM2-1.7B-Instruct-q4f16_1_cs1k-webgpu.wasm` | `a1018e99fde3effb6e3c07ca5fbda47ad450c3666e623b52118ea3284f899acf` |
| Pro | `Llama-3_1-8B-Instruct-q4f16_1_cs1k-webgpu.wasm` | `df6ffc0f7c303d49b2a426457f18f823632b9fe2d014c764ca6f7e9a46b5bf2e` |

The full URLs, byte lengths and aggregate manifest hash are retained in `licenses/runtime-asset-hashes.json`. The same report records the WebLLM v0.2.89 esm.run/jsDelivr entry response (6,179,423 bytes; SHA-256 `f87bcc4df7e6d545106fa28bd6804770a9be5451319a946986de443b447c3f2d`) and a complete discovered ESM graph of one module (aggregate graph SHA-256 `9bbadb47fa9c7a18fc1a693f88a7a5df4e5c7d21d25150aed9e8d206ab02b360`). The inspected binary repository revision has no root `LICENSE` file. These compiled model-specific binaries therefore remain subject to review alongside their corresponding model terms and the MLC/WebLLM toolchain; the hashes prove byte identity, not a separate licence grant.

K2-X pins both the model weight repositories and the corresponding compiled WASM libraries. The Pro model remains disabled in the UI until the operator has reviewed and accepted the Meta Llama 3.1 terms and completed the required artifact review.

## SmolLM2 models

The Lite and Standard tiers use SmolLM2 model family weights converted for MLC/WebLLM. The original Hugging Face model cards identify the SmolLM2 family as Apache-2.0:

- 360M: https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct
- 1.7B: https://huggingface.co/HuggingFaceTB/SmolLM2-1.7B-Instruct
- Model family repository: https://github.com/huggingface/smollm

**Automated immutable asset evidence (8 Dec 2026):** `licenses/runtime-asset-hashes.json` now records complete SHA-256 manifests for every file at the three pinned model revisions: Lite (17 files; 207,365,832 bytes), Standard (46 files; 966,375,820 bytes), and Pro (50 files; 2,166,323,294 bytes). The aggregate manifest SHA-256 values are recorded in `licenses/model-provenance.json`. The WebLLM v0.2.89 `esm.run` entry response is also hashed (SHA-256 `f87bcc4df7e6d545106fa28bd6804770a9be5451319a946986de443b447c3f2d`, 6,179,423 bytes). These hashes establish the captured bytes, not legal permission, conversion provenance, or transitive module integrity.

**Pinned runtime artifacts:** WebLLM v0.2.89's upstream configuration confirms the three model IDs. K2-X pins Lite to `1e6b2ca3684e2bc8a6d39eb36e8d6cd51eb12bda`, Standard to `84f57f8580a9d8d623266b600ad4273bb9fd84c1`, and Pro to `ac109a0e5f6dc3c2f4fbe02c20192f9f4665900d`. `public/local-ai.js` rewrites the model URL to each immutable revision. **Still required:** complete file lists, per-file SHA-256 hashes, conversion/build provenance, and any model-specific notices. The original model-family licence alone is not enough to verify the conversion bundle. K2-X now records the complete immutable-revision file list, per-file SHA-256 values and aggregate manifest SHA-256 for all three model repositories in `licenses/runtime-asset-hashes.json`; the manifest hashes and file counts are referenced from `licenses/model-provenance.json`. Still required: the exact MLC conversion/build provenance and an authoritative licence/NOTICE determination for each converted artifact.

## Llama 3.1 8B

The Pro tier uses `Llama-3.1-8B-Instruct-q4f16_1-MLC`.

- Official Meta licence: https://github.com/meta-llama/llama-models/blob/main/models/llama3_1/LICENSE
- Official Acceptable Use Policy: https://llama.meta.com/llama3_1/use-policy
- Official model card: https://huggingface.co/meta-llama/Llama-3.1-8B-Instruct

The Meta Llama 3.1 Community License is a custom agreement, not an OSI standard licence. It includes use, redistribution, attribution, acceptable-use and additional commercial terms. Review the complete agreement and policy before enabling the model for users or redistributing any weights. Meta's licence includes a special threshold condition for products with more than 700 million monthly active users; other obligations may apply regardless of scale.

If you distribute Llama Materials, preserve the required attribution notice and provide the agreement. If the model is only fetched directly by each end user from an authorized upstream source, determine whether the integration and distribution path triggers any separate obligations. Obtain legal review rather than assuming.

## General rule

Do not mark a model as fully cleared solely because WebLLM can load it. Runtime compatibility and legal permission are separate checks. Record exact upstream URLs, commit/revision identifiers, hashes, licence text and required notices for every quantized model release.
