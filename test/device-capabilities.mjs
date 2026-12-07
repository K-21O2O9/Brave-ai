import assert from 'node:assert/strict';
import {
  inspectDeviceCapabilities,
  recommendModelTier,
  modelTierWarning,
} from '../public/engine/device-capabilities.js';

const supportedEnvironment = { Worker: class {}, MessageChannel: class {}, WebAssembly: {} };
const noGpu = inspectDeviceCapabilities({ deviceMemory: 4, storage: {} }, supportedEnvironment);
assert.equal(noGpu.webgpu, false);
assert.equal(recommendModelTier(noGpu).tier, null);
assert.match(recommendModelTier(noGpu).reason, /WebGPU/);
assert.match(modelTierWarning('lite', noGpu), /requires WebGPU/);
console.log('  ✓ browsers without WebGPU are detected without user-agent assumptions');

const lowMemory = inspectDeviceCapabilities({ gpu: {}, deviceMemory: 3, storage: {} }, supportedEnvironment);
assert.equal(lowMemory.webgpu, true);
assert.equal(lowMemory.deviceMemoryGB, 3);
assert.equal(recommendModelTier(lowMemory).tier, 'lite');
assert.match(modelTierWarning('standard', lowMemory), /4 GB or less/);
console.log('  ✓ lower-memory devices receive a Lite recommendation');

const unknownMemory = inspectDeviceCapabilities({ gpu: {}, storage: {} }, supportedEnvironment);
assert.equal(unknownMemory.deviceMemoryGB, null);
assert.equal(recommendModelTier(unknownMemory).tier, 'lite');
assert.match(modelTierWarning('pro', unknownMemory), /not reported/);
console.log('  ✓ browsers that hide deviceMemory use a conservative recommendation');

const noWorkers = inspectDeviceCapabilities(
  { gpu: {}, deviceMemory: 8, storage: {} },
  { MessageChannel: class {}, WebAssembly: {} }
);
assert.equal(noWorkers.workers, false);
assert.equal(recommendModelTier(noWorkers).tier, null);
assert.match(modelTierWarning('lite', noWorkers), /Web Workers/);
console.log('  ✓ missing Worker APIs disable local inference without blocking server fallback');

const midRange = recommendModelTier({ webgpu: true, deviceMemoryGB: 8 });
assert.equal(midRange.tier, 'standard');
const highEnd = recommendModelTier({ webgpu: true, deviceMemoryGB: 16 });
assert.equal(highEnd.tier, 'pro');
assert.equal(modelTierWarning('lite', { webgpu: true, deviceMemoryGB: 8 }), '');
console.log('  ✓ Standard and Pro recommendations use capability signals');

console.log('All device-capability tests passed.');
