/**
 * Runtime capability detection for K2-X local inference.
 * Feature detection is used instead of browser-name sniffing. Device-memory
 * reports are coarse hints, not guarantees of available GPU memory.
 */
export function inspectDeviceCapabilities(navigatorLike = globalThis.navigator, environment = globalThis) {
  const reportedMemory = Number(navigatorLike?.deviceMemory);
  return {
    webgpu: Boolean(navigatorLike?.gpu),
    workers: typeof environment?.Worker === 'function',
    messageChannel: typeof environment?.MessageChannel === 'function',
    webAssembly: typeof environment?.WebAssembly !== 'undefined',
    storage: Boolean(navigatorLike?.storage),
    deviceMemoryGB: Number.isFinite(reportedMemory) && reportedMemory > 0 ? reportedMemory : null,
  };
}

/**
 * Recommend a safe first choice. Unknown memory is treated conservatively:
 * recommend Lite, but leave explicit selection to the user and actual GPU checks.
 */
export function recommendModelTier(capabilities = {}) {
  if (!capabilities.webgpu) {
    return { tier: null, reason: 'This browser does not expose WebGPU; local WebLLM inference is unavailable.' };
  }
  if (capabilities.workers === false) {
    return { tier: null, reason: 'This browser cannot create Web Workers required for local inference.' };
  }
  if (capabilities.webAssembly === false) {
    return { tier: null, reason: 'This browser does not support WebAssembly required by the local inference runtime.' };
  }
  const memory = Number(capabilities.deviceMemoryGB);
  if (!Number.isFinite(memory) || memory <= 0) {
    return { tier: 'lite', reason: 'Device memory is not reported by this browser, so Lite is the safest starting point.' };
  }
  if (memory <= 4) {
    return { tier: 'lite', reason: 'The browser reports 4 GB or less of device memory; Lite reduces memory pressure.' };
  }
  if (memory >= 12) {
    return { tier: 'pro', reason: 'The browser reports at least 12 GB of device memory; Pro may be suitable if the GPU also meets its requirements.' };
  }
  if (memory >= 6) {
    return { tier: 'standard', reason: 'The browser reports enough device memory to consider Standard; GPU feature checks still apply.' };
  }
  return { tier: 'lite', reason: 'The reported device memory is limited; Lite is the safer starting point.' };
}

/** Return a user-facing compatibility explanation for a selected local model. */
export function modelTierWarning(tier, capabilities = {}) {
  if (!capabilities.webgpu) return 'Local models require WebGPU in this browser.';
  if (capabilities.workers === false) return 'Local models require Web Workers in this browser.';
  if (capabilities.webAssembly === false) return 'Local models require WebAssembly in this browser.';
  const memory = Number(capabilities.deviceMemoryGB);
  if (!Number.isFinite(memory) || memory <= 0) {
    return tier === 'lite'
      ? 'Device memory is not reported. Lite is recommended; actual GPU support will be checked during activation.'
      : 'Device memory is not reported. This model may exceed available resources; activation can fail on this device.';
  }
  if (memory <= 4 && tier !== 'lite') return 'This device reports 4 GB or less of memory. Use Lite to reduce the risk of browser lag or termination.';
  if (tier === 'pro' && memory < 12) return 'Pro has high runtime memory requirements. The reported device memory is below the recommended 12 GB.';
  if (tier === 'standard' && memory < 6) return 'Standard may be unstable on this device. Lite is the safer option.';
  return '';
}
