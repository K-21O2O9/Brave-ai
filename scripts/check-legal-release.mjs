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
  if (model.status !== 'verified' || !model.resolvedRevision || !model.fileManifestSha256) {
    blockers.push('Model artifact is not pinned and verified: ' + model.tier + ' (' + model.modelId + ')');
  }
  if (model.tier === 'Pro' && model.operatorAcceptedMetaTerms !== true) {
    blockers.push('Meta Llama terms have not been recorded as reviewed and accepted by the operator.');
  }
}
if (models.runtime?.status !== 'verified') {
  blockers.push('WebLLM runtime licence/version evidence has not been fully release-verified.');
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
