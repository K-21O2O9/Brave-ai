# K2-X License Coverage Status

**Audit date:** 7 December 2026  
**Source lockfile:** [K2-X/package-lock.json](https://github.com/K-21O2O9/K2-X/blob/main/package-lock.json)  
**Shared archive:** [Docu Blend Studio / licenses](https://github.com/K-21O2O9/Docu-Blend-Studio/tree/main/licenses)

## Executive status

The K2-X lockfile contains **141 installed package instances**. These were compared by exact package name and version against the existing Docu Blend Studio proof manifest.

| Status | Count | Meaning |
|---|---:|---|
| Notice text already present for exact package version | 34 | Exact-version notice text exists in the existing shared proof archive |
| Notice text still required | 106 | Licence identifier is declared, but an exact-version notice text was not found in the shared archive |
| Review required | 1 | No reliable licence identifier was found in the lockfile/cache; do not treat as cleared |

**Important:** “Covered” here means only that the matching package/version notice text was found in the existing shared archive. It is not a legal certification, does not prove the package's provenance, and does not establish that every upstream attribution, source-offer, patent, trademark, or redistribution condition has been met.

## Download / review list

- Download and add the official licence and copyright notice for every package marked `NOTICE_TEXT_REQUIRED` in [K2-X-LICENSE-INVENTORY.json](./K2-X-LICENSE-INVENTORY.json). Each record links to its exact npm package/version metadata page.
- Investigate `png-js@1.1.0` separately. The lockfile does not declare its licence. Obtain the upstream package's authoritative licence and provenance before distributing it.
- For packages with compound expressions such as `(MIT OR GPL-3.0-or-later)`, document which licence option is being relied on and confirm the selected terms.
- Re-run the audit whenever either package lockfile changes.

## Model and runtime assets

| Component | Terms/status | Action |
|---|---|---|
| WebLLM 0.2.89 | Apache-2.0; upstream licence text included in this folder | Retain the Apache notice and required attribution |
| SmolLM2-360M-Instruct MLC | Model family is published under Apache-2.0; exact MLC-converted artifact provenance must be confirmed | Keep model card/licence link and verify the exact MLC model repository files |
| SmolLM2-1.7B-Instruct MLC | Model family is published under Apache-2.0; exact MLC-converted artifact provenance must be confirmed | Same verification required |
| Llama-3.1-8B-Instruct MLC | Meta Llama 3.1 Community License + Acceptable Use Policy | Review/accept Meta terms; include required notices; verify exact MLC conversion provenance before distributing weights |

Model weights are fetched remotely by WebLLM and are not committed in either Git repository. A model's upstream family licence does not automatically prove the licence and provenance of every quantized conversion.

## What to download

1. **For each dependency:** use the exact package/version source URL in the JSON inventory; download its authoritative `LICENSE`, `COPYING`, `NOTICE` or equivalent from the package publisher. Do not rely only on an SPDX identifier.
2. **For WebLLM:** the Apache-2.0 text is supplied as `Apache-2.0.txt`; upstream project is linked in [MODEL-LICENSES.md](./MODEL-LICENSES.md).
3. **For SmolLM2:** obtain the official Hugging Face model card/licence and check the MLC-converted model artifact's own repository metadata.
4. **For Llama 3.1:** read the bundled Meta licence text and current Acceptable Use Policy; use Meta's official links in [MODEL-LICENSES.md](./MODEL-LICENSES.md). Do not redistribute gated weights unless the exact terms permit it and all required conditions are met.

## Scope and exclusions

This audit covers the K2-X npm lockfile and the three model tiers documented in the K2-X README. It does not establish clearance for:
- Runtime downloads or CDN assets not enumerated in the lockfile (including transitive browser modules, fonts, icons, templates, search results or remote datasets).
- User-imported files, generated content, fonts embedded in documents, images, or third-party repository content.
- Trademarks, patents, privacy/publicity rights, export controls, consumer law, tax, or jurisdiction-specific obligations.
- Any changes after the audit date.

This is a compliance tracking document, not legal advice. Have a qualified IP lawyer review the final distribution and your business model, especially if you charge for access, redistribute model assets, or operate in multiple jurisdictions.
