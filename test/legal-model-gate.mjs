import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../public/local-ai.js", import.meta.url), "utf8");
const provenance = JSON.parse(await readFile(new URL("../licenses/model-provenance.json", import.meta.url), "utf8"));
const pro = provenance.models.find((model) => model.tier === "Pro");

assert.match(source, /const PRO_MODEL_RELEASE_APPROVED = false/);
assert.match(source, /if \(tier === "pro" && !PRO_MODEL_RELEASE_APPROVED\)/);
assert.match(source, /MLC_MODEL_LIBRARY_REVISION = "[a-f0-9]{40}"/);
assert.match(source, /model_lib: MLC_MODEL_LIBRARY_BASE \+ tier\.modelLibrary/);
assert.match(source, /record\.model_id\.startsWith\(item\.modelId \+ "-"\)/);
assert.equal(pro?.runtimeEnabled, false, "Pro must remain disabled until operator terms review");
assert.equal(pro?.operatorAcceptedMetaTerms, false, "Meta terms must not be marked accepted without operator approval");
assert.match(pro?.disabledUntil || "", /Meta Llama 3.1 Community License and Acceptable Use Policy/);

console.log("K2-X legal model gate passed: Pro is fail-closed and model/library URLs are pinned.");
