# K2-X Licence Coverage Status — Historical Archive Comparison

**Snapshot date:** 7 December 2026  
**Status:** HISTORICAL — this comparison is superseded for release decisions by the current lockfile-based checks in `scripts/check-licenses.mjs` and the generated `THIRD_PARTY_LICENSES.md`.

This file compares the K2-X lockfile with the Docu Blend Studio proof archive as it existed on 7 December 2026. It does **not** describe the current K2-X notice files and must not be used as a current missing-notice count.

The historical comparison contained 141 lockfile package instances and classified them as follows:

| Historical archive comparison | Count | Meaning |
|---|---:|---|
| Exact-version notice text found in the shared Docu Blend archive | 34 | Matching notice was present in that other repository's archive |
| Exact-version notice text not found in that shared archive | 106 | No match in that archive; this did not mean the K2-X package had no notice |
| Review required | 1 | `png-js@1.1.0` had no declared licence field |

The 34/106 figures measure only a cross-repository archive comparison. They are not a statement that 106 licences were missing or that 106 dependencies were unlicensed.

## Current source of truth

For the exact current lockfile, run:

```bash
npm ci
npm run licenses
npm run licenses:check
npm run licenses:release-check
```

The current checker scans all lockfile package instances, validates generated notice files for every unique package/version pair, and fails when provenance is provisional or notices are missing. The current lockfile contains 141 package instances; 140 declare a licence field. `png-js@1.1.0` remains provisional because the exact 1.1.0 npm archive or immutable upstream tag has not been verified.

## Model and runtime assets

The exact MLC model artifact revisions, file manifests and hashes are not yet recorded. See [MODEL-LICENSES.md](./MODEL-LICENSES.md) and [model-provenance.json](./model-provenance.json). The base-model licence does not automatically establish permission for a quantized conversion.

- WebLLM 0.2.89: Apache-2.0 runtime licence text is retained.
- SmolLM2 360M and 1.7B: base model family is identified as Apache-2.0; exact MLC artifact provenance remains pending.
- Llama 3.1 8B: Meta Llama 3.1 Community License and Acceptable Use Policy apply; exact MLC artifact provenance and operator terms review remain pending.

Model weights are fetched remotely and are not committed to this repository. Do not rehost or redistribute them until exact revisions, hashes, conversion provenance, terms and required notices are verified.

## Scope

This historical comparison does not clear runtime CDN assets, fonts, datasets, user-imported content, generated content, trademarks, patents, privacy/publicity rights, export controls or jurisdiction-specific obligations. It is not legal advice or a legal certification.
