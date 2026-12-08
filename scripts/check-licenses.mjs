import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
const provenance = JSON.parse(fs.readFileSync(path.join(root, 'licenses/fallback/provenance.json'), 'utf8'));
const fallbackRoot = path.resolve(root, 'licenses/fallback') + path.sep;
const packages = Object.entries(lock.packages || {}).filter(([name, item]) => name && item && item.version);
const missingMetadata = packages.filter(([name, item]) => !String(item.license || '').trim());

function packageNameFromLockPath(lockPath) {
  return lockPath.split('/node_modules/').pop().replace(/^node_modules\//, '');
}

function hasDocumentedFallback(lockPath, item) {
  const key = packageNameFromLockPath(lockPath) + '@' + item.version;
  const record = provenance[key];
  if (!record || !record.path || !record.source || !record.basis) return false;
  const file = path.resolve(root, record.path);
  if (!file.startsWith(fallbackRoot) || !fs.existsSync(file)) return false;
  const text = fs.readFileSync(file, 'utf8');
  return /Permission is hereby granted/i.test(text) && /Copyright/i.test(text);
}

const evidenceBacked = missingMetadata.filter(([name, item]) => hasDocumentedFallback(name, item));
const unresolved = missingMetadata.filter(([name, item]) => !hasDocumentedFallback(name, item));

console.log('K2-X dependency licence metadata check');
console.log('Package instances:', packages.length);
console.log('Declared licence metadata:', packages.length - missingMetadata.length);
console.log('Missing metadata with documented exact-version notice evidence:', evidenceBacked.length);
console.log('Unresolved licence metadata:', unresolved.length);

if (evidenceBacked.length) {
  console.warn('\nThe following package(s) omit licence metadata in package-lock.json but have an explicit fallback notice and documented source evidence:');
  for (const [name, item] of evidenceBacked) {
    console.warn('- ' + packageNameFromLockPath(name) + '@' + item.version + ' — ' + provenance[packageNameFromLockPath(name) + '@' + item.version].source);
  }
}

if (unresolved.length) {
  console.error('\nRelease blocked: the following packages have neither a declared licence field nor documented exact-version notice evidence:');
  for (const [name, item] of unresolved) {
    console.error('- ' + packageNameFromLockPath(name) + '@' + item.version + ' (' + (item.resolved || 'source URL unavailable') + ')');
  }
  process.exitCode = 1;
} else {
  console.log('\nAll installed package records have a declared licence or a documented exact-version fallback notice. Read each licence and provenance record before release; this check is not legal clearance.');
}
