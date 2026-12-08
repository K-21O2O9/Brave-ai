import fs from 'node:fs';

const lockPath = new URL('../package-lock.json', import.meta.url);
const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
const packages = Object.entries(lock.packages || {}).filter(([name, item]) => name && item && item.version);
const unresolved = packages.filter(([name, item]) => !String(item.license || '').trim());

console.log('K2-X dependency licence metadata check');
console.log('Package instances:', packages.length);
console.log('Declared licence metadata:', packages.length - unresolved.length);
console.log('Unresolved licence metadata:', unresolved.length);

if (unresolved.length) {
  console.error('\nRelease blocked: the following packages have no licence field in package-lock.json:');
  for (const [name, item] of unresolved) {
    console.error('- ' + name + '@' + item.version + ' (' + (item.resolved || 'source URL unavailable') + ')');
  }
  console.error('\nDo not guess a licence. Obtain authoritative evidence for this exact version or replace/remove the dependency, regenerate the lockfile, and rerun this check.');
  process.exitCode = 1;
} else {
  console.log('All installed package records declare a licence. Read each licence before release; this check is not legal clearance.');
}
