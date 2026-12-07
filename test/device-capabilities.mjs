import assert from 'node:assert/strict';
import {
  inspectDeviceCapabilities,
  probeWebGPUAdapter,
  recommendModelTier,
  modelTierWarning,
} from '../public/engine/device-capabilities.js';

const supportedEnvironment = {
  Worker: class {},
  MessageChannel: class {},
  WebAssembly: {},
  isSecureContext: true,
};
const noGpu = inspectDeviceCapabilities({ deviceMemory: 4, storage: {} }, supportedEnvironment);
assert.equal(noGpu.webgpu, false);
assert.equal(recommendModelTier(noGpu).tier, null);
assert.match(recommendModelTier(noGpu).reason, /WebGPU/);
assert.match(modelTierWarning('lite', noGpu), /require WebGPU/);
console.log('  ✓ browsers without WebGPU are detected without user-agent assumptions');

const noAdapter = await probeWebGPUAdapter(
  { gpu: { requestAdapter: async () => null }, deviceMemory: 4 },
  supportedEnvironment
);
assert.equal(noAdapter.available, false);
assert.match(noAdapter.reason, /compatible GPU adapter/);
assert.equal(recommendModelTier({
  webgpu: true,
  webgpuAdapterAvailable: false,
  webgpuReason: noAdapter.reason,
}).tier, null);
console.log('  ✓ an exposed WebGPU API without a real adapter is treated as unsupported');

const adapter = { features: new Set(['shader-f16']), limits: { maxBufferSize: 1024 } };
const workingAdapter = await probeWebGPUAdapter(
  { gpu: { requestAdapter: async () => adapter }, deviceMemory: 8 },
  supportedEnvironment
);
assert.equal(workingAdapter.available, true);
assert.equal(workingAdapter.adapter, adapter);
assert.deepEqual(workingAdapter.features, ['shader-f16']);
console.log('  ✓ supported adapters and GPU features are detected');

const rejectedAdapter = await probeWebGPUAdapter(
  { gpu: { requestAdapter: async () => { throw new Error('GPU process unavailable'); } } },
  supportedEnvironment
);
assert.equal(rejectedAdapter.available, false);
assert.match(rejectedAdapter.reason, /GPU process unavailable/);
console.log('  ✓ adapter initialisation failures become readable compatibility results');

const insecure = await probeWebGPUAdapter(
  { gpu: { requestAdapter: async () => adapter } },
  { ...supportedEnvironment, isSecureContext: false }
);
assert.equal(insecure.available, false);
assert.match(insecure.reason, /HTTPS/);
console.log('  ✓ insecure contexts do not attempt WebGPU startup');

const lowMemory = inspectDeviceCapabilities({ gpu: { requestAdapter() {} }, deviceMemory: 3, storage: {} }, supportedEnvironment);
assert.equal(lowMemory.webgpu, true);
assert.equal(lowMemory.deviceMemoryGB, 3);
assert.equal(recommendModelTier({ ...lowMemory, webgpuAdapterAvailable: true }).tier, 'lite');
assert.match(modelTierWarning('standard', lowMemory), /4 GB or less/);
console.log('  ✓ lower-memory devices receive a Lite recommendation');

const unknownMemory = inspectDeviceCapabilities({ gpu: { requestAdapter() {} }, storage: {} }, supportedEnvironment);
assert.equal(unknownMemory.deviceMemoryGB, null);
assert.equal(recommendModelTier({ ...unknownMemory, webgpuAdapterAvailable: true }).tier, 'lite');
assert.match(modelTierWarning('pro', unknownMemory), /not reported/);
console.log('  ✓ browsers that hide deviceMemory use a conservative recommendation');

const noWorkers = inspectDeviceCapabilities(
  { gpu: { requestAdapter() {} }, deviceMemory: 8, storage: {} },
  { MessageChannel: class {}, WebAssembly: {}, isSecureContext: true }
);
assert.equal(noWorkers.workers, false);
assert.equal(recommendModelTier(noWorkers).tier, null);
assert.match(modelTierWarning('lite', noWorkers), /Web Workers/);
console.log('  ✓ missing Worker APIs disable local inference without blocking server fallback');

const midRange = recommendModelTier({ webgpu: true, webgpuAdapterAvailable: true, deviceMemoryGB: 8 });
assert.equal(midRange.tier, 'standard');
const highEnd = recommendModelTier({ webgpu: true, webgpuAdapterAvailable: true, deviceMemoryGB: 16 });
assert.equal(highEnd.tier, 'pro');
assert.equal(modelTierWarning('lite', { webgpu: true, webgpuAdapterAvailable: true, deviceMemoryGB: 8 }), '');
console.log('  ✓ Standard and Pro recommendations use capability signals');

console.log('All device-capability tests passed.');
