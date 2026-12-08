# K2-X — Third-Party Software, Model and Asset Notices

**Status: NOT CLEARED FOR PUBLIC REDISTRIBUTION.** This is an inventory of current dependencies and identified assets, not legal advice, a complete SBOM, permission from rights holders or a licence-compliance certificate.

## npm dependencies

The committed `package-lock.json` currently contains **141 installed package instances**. A lockfile scan found a declared licence field for 140 package entries and no declared licence for `png-js@1.1.0`. An earlier exact-version comparison with the Docu Blend Studio shared archive recorded 34 exact-version notice texts already present and 106 not present in that shared archive. That was an archive-coverage comparison, not a check of files shipped in each K2-X package.

A K2-X build-time scan on 8 December 2026 examined **131 unique installed package name/version pairs** (the count is lower than 141 because repeated identical versions are deduplicated). The generator copied 123 notice files directly from installed packages and, after separate verification against the matching upstream v0.1.80 Git tag, copied one MIT licence for `@napi-rs/canvas-linux-x64-gnu@0.1.80`. **Seven package versions remain flagged** because the installed package did not include a matching licence/notice file:

- `brotli@1.3.3`
- `cookie-signature@1.0.7`
- `dfa@1.2.0`
- `fontkit@2.0.4`
- `isarray@1.0.0`
- `pg-types@2.2.0`
- `pgpass@1.0.5`

The verified canvas fallback is recorded in `licenses/fallback/provenance.json`, with the upstream URL, release tag and Git blob SHA. The generator publishes copied files and missing-file warnings at `/third-party-licenses.html` during Render builds. It does not manufacture licence texts for unresolved packages.

### Must be resolved before redistributing K2-X source/builds

| Package | Current lockfile evidence | Required action |
| --- | --- | --- |
| `png-js@1.1.0` | No licence declaration in the lockfile | Obtain the authoritative upstream licence and provenance. Do not distribute or mark cleared until confirmed. |
| `jszip@3.10.2` | `(MIT OR GPL-3.0-or-later)` | Confirm the intended licence option from the exact upstream release, retain required notices and document the choice. |
| `pako@1.0.11` | `(MIT AND Zlib)` | Preserve and comply with both licence texts/conditions. |
| Earlier 106 archive gaps | The earlier comparison did not find these texts in the shared Docu Blend Studio licence archive | The new build generator copies notices found in K2-X's installed packages; only the seven exact package versions listed above remain without packaged notice files in the latest scan. |

140 lockfile licence identifiers do not establish that the corresponding notice text is already shipped. The source lockfile, actual bundled modules and final production artifact must be inspected together. The seven remaining missing-package-file entries are not necessarily unlicensed; they require an authoritative exact-version source and provenance before being treated as satisfied. The `png-js@1.1.0` missing SPDX declaration remains a separate manual provenance/licence check even if a notice file is packaged.

## Models and browser assets

| Component | Recorded information | Status/action |
| --- | --- | --- |
| WebLLM 0.2.89 | Apache-2.0 notice is present in the shared Studio archive | Preserve Apache licence and copyright notices in the distributed product. |
| SmolLM2-360M-Instruct MLC | Model family is reported as Apache-2.0 | Verify exact MLC-converted repository, weights, tokenizer, config, quantisation and provenance. |
| SmolLM2-1.7B-Instruct MLC | Model family is reported as Apache-2.0 | Verify exact MLC-converted repository, weights, tokenizer, config, quantisation and provenance. |
| Llama-3.1-8B-Instruct MLC | Meta Llama 3.1 Community License and Acceptable Use Policy apply to the model family | Review current Meta terms, exact model card and converted artifact provenance. Do not assume ordinary Apache-2.0 rights apply. |
| CDN/module/model files | Some model weights and browser assets are downloaded at runtime | Inventory exact URLs, versions, notices, checksums and providers used in production. |

Useful upstream starting points:
- WebLLM: https://github.com/mlc-ai/web-llm
- Apache License 2.0: https://www.apache.org/licenses/LICENSE-2.0
- Meta Llama licence information: https://www.llama.com/llama3_1/license/
- SmolLM2 model family: https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct and https://huggingface.co/HuggingFaceTB/SmolLM2-1.7B-Instruct

A family model licence does not itself prove the exact MLC-converted weight artifact's provenance or compliance. Check the actual files and metadata served to users.

## What counts as permission

An SPDX string in package.json or package-lock.json is a licence identifier, not the full permission text. A repository README, a third-party notice page or the existence of a download URL is not a licence. Download the exact upstream licence/NOTICE/COPYING file and retain attribution and source provenance. Obtain written permission from the actual rights holder if the proposed use is not granted by the applicable licence.

Do not treat an automated audit count as proof that model, package, font, icon, dataset, template, source-code or trademark rights have been cleared.

## Refresh policy

Rerun the licence/SBOM audit whenever package-lock.json, package.json, model configuration, CDN fallback, web research sources or shipped assets change. The final release record must identify the exact commit and build artifact reviewed.
