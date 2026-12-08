import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
const provenance = JSON.parse(fs.readFileSync(path.join(root, 'licenses/fallback/provenance.json'), 'utf8'));
const packages = Object.entries(lock.packages || {}).filter(([name, item]) => name && item && item.version);
const outputRoot = path.join(root, 'public', 'third-party-licenses');

function packageNameFromLockPath(lockPath) {
  return lockPath.split('/node_modules/').pop().replace(/^node_modules\//, '');
}

function safeName(value) {
  const slug = String(value).replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 100) || 'package';
  const digest = createHash('sha256').update(String(value)).digest('hex').slice(0, 10);
  return slug + '-' + digest;
}

function hasValidFallback(lockPath, item) {
  const key = packageNameFromLockPath(lockPath) + '@' + item.version;
  const record = provenance[key];
  if (!record?.path || !record?.source || !record?.basis) return false;
  const file = path.resolve(root, record.path);
  const fallbackRoot = path.resolve(root, 'licenses/fallback') + path.sep;
  return file.startsWith(fallbackRoot) && fs.existsSync(file) && fs.statSync(file).isFile();
}

const missingMetadata = packages.filter(([, item]) => !String(item.license || '').trim());
const unresolvedMetadata = missingMetadata.filter(([lockPath, item]) => !hasValidFallback(lockPath, item));
const provisional = Object.entries(provenance).filter(([, record]) => record?.evidence_level === 'provisional');
const uniquePackages = new Set(packages.map(([lockPath, item]) => packageNameFromLockPath(lockPath) + '@' + item.version));
const generatedRegisterPath = path.join(root, 'THIRD_PARTY_LICENSES.md');
const generatedRegister = fs.existsSync(generatedRegisterPath) ? fs.readFileSync(generatedRegisterPath, 'utf8') : '';
const generatedCount = Number(generatedRegister.match(/Installed package versions scanned:\s*(\d+)/)?.[1] || 0);
const packageHeadings = generatedRegister.split('\n').filter((line) => line.startsWith('## ') && line.includes('@'));
const manualReviewStart = generatedRegister.indexOf('## Packages requiring manual review');
const scopeStart = generatedRegister.indexOf('## Scope and limitations', manualReviewStart);
const manualReviewSection = manualReviewStart >= 0
  ? generatedRegister.slice(manualReviewStart, scopeStart >= 0 ? scopeStart : undefined)
  : '';
const manualReviewItems = manualReviewSection.split('\n').filter((line) =>
  line.startsWith('- ') && !line.includes('No installed package lacked a matching notice file')
);
const missingPublishedNotices = generatedRegister
  ? (manualReviewStart < 0 ? ['generated register has no manual-review section'] : manualReviewItems)
  : ['generated THIRD_PARTY_LICENSES.md register is missing'];
const registerCountMismatch = generatedCount === 0 || packageHeadings.length !== generatedCount;

console.log('K2-X dependency licence verification');
console.log('Lockfile package instances:', packages.length);
console.log('Unique package/version pairs in lockfile:', uniquePackages.size);
console.log('Installed package versions in generated register:', generatedCount);
console.log('Package headings in generated register:', packageHeadings.length);
if (registerCountMismatch) console.warn('Generated register count/headings need reconciliation; compare installed-tree scan with the lockfile before release.');
console.log('Declared licence metadata:', packages.length - missingMetadata.length);
console.log('Missing metadata with a fallback record:', missingMetadata.length - unresolvedMetadata.length);
console.log('Packages without a published notice file:', missingPublishedNotices.length);
console.log('Provisional provenance records:', provisional.length);

if (missingMetadata.length) {
  console.log('\nPackages without declared lockfile licence metadata:');
  for (const [lockPath, item] of missingMetadata) {
    const key = packageNameFromLockPath(lockPath) + '@' + item.version;
    console.log('- ' + key + (hasValidFallback(lockPath, item) ? ' — fallback exists' : ' — NO VALID FALLBACK'));
  }
}
if (provisional.length) {
  console.error('\nProvisional evidence is not legal clearance:');
  for (const [key, record] of provisional) console.error('- ' + key + ' — ' + record.basis);
}
if (missingPublishedNotices.length) {
  console.error('\nMissing generated notice files:');
  for (const key of missingPublishedNotices) console.error('- ' + key);
}
if (unresolvedMetadata.length) {
  console.error('\nUnresolved metadata records:');
  for (const [lockPath, item] of unresolvedMetadata) console.error('- ' + packageNameFromLockPath(lockPath) + '@' + item.version);
}

if (missingPublishedNotices.length || unresolvedMetadata.length || registerCountMismatch) {
  console.error('\nLICENCE INVENTORY CHECK FAILED. Resolve missing notices and metadata before release.');
  process.exitCode = 1;
} else if (provisional.length) {
  console.warn('\nDependency notice inventory is complete, but provisional evidence remains. The separate licenses:release-check gate will block release.');
} else {
  console.log('\nDependency notice inventory is complete. This is not a legal opinion or a substitute for reviewing each licence.');
}
