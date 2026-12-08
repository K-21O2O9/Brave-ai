import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const provenance = JSON.parse(fs.readFileSync(path.join(root, 'licenses/fallback/provenance.json'), 'utf8'));
const models = JSON.parse(fs.readFileSync(path.join(root, 'licenses/model-provenance.json'), 'utf8'));
const blockers = [];

for (const [name, record] of Object.entries(provenance)) {
  if (record?.evidence_level === 'provisional') blockers.push('Dependency provenance is provisional: ' + name);
}
for (const model of models.models || []) {
  if (!model.resolvedRevision) blockers.push('Model artifact has no immutable repository revision: ' + model.tier + ' (' + model.modelId + ')');
  if (!model.fileManifestSha256) blockers.push('Model file manifest SHA-256 is not recorded: ' + model.tier + ' (' + model.modelId + ')');
  if (model.status !== 'verified') blockers.push('Model artifact licence/provenance review is not complete: ' + model.tier + ' (' + model.status + ')');
  if (model.tier === 'Pro' && model.operatorAcceptedMetaTerms !== true) {
    blockers.push('Meta Llama terms have not been recorded as reviewed and accepted by the operator.');
  }
}
if (!models.runtime?.sourceRevision) blockers.push('WebLLM runtime source is not pinned to an immutable upstream revision.');
if (!models.runtime?.modelLibraryRevision) blockers.push('Compiled WebLLM model-library source is not pinned to an immutable revision.');
if (!models.runtime?.modelLibraryManifestSha256) blockers.push('Compiled WebLLM model-library manifest SHA-256 is not recorded.');
if (!models.runtime?.moduleGraphComplete) blockers.push('WebLLM transitive module graph is incomplete or has not been captured.');
if (models.runtime?.modelLibraryStatus !== 'verified') blockers.push('Compiled WebLLM model-library licence review is not complete.');
for (const model of models.models || []) {
  if (!/^[a-f0-9]{64}$/i.test(model.modelLibrarySha256 || '')) {
    blockers.push('Compiled model-library SHA-256 is missing: ' + model.tier);
  }
}
if (models.runtime?.status !== 'verified') {
  blockers.push('WebLLM entry and discovered module graph hashes are recorded, but compiled model-library licence review and actual browser-delivery verification remain outstanding.');
}

console.log('K2-X legal release gate');
if (blockers.length) {
  console.error('BLOCKED — outstanding evidence/approval items:');
  for (const blocker of blockers) console.error('- ' + blocker);
  console.error('\nThis gate intentionally fails closed. Do not publish/rehost model weights or describe the project as fully licence-cleared until these items are resolved.');
  process.exitCode = 1;
} else {
  console.log('All tracked dependency and model provenance checks are marked verified. Human legal review is still required.');
}
