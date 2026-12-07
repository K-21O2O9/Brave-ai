/**
 * Runtime capability detection for K2-X local inference.
 * Browser feature flags are only preliminary signals. WebGPU must return a
 * real adapter before a local model can be activated.
 */
export function inspectDeviceCapabilities(navigatorLike = globalThis.navigator, environment = globalThis) {
  const reportedMemory = Number(navigatorLike?.deviceMemory);
  return {
    webgpu: typeof navigatorLike?.gpu?.requestAdapter === 'function',
    workers: typeof environment?.Worker === 'function',
    messageChannel: typeof environment?.MessageChannel === 'function',
    webAssembly: typeof environment?.WebAssembly !== 'undefined',
    storage: Boolean(navigatorLike?.storage),
    secureContext: environment?.isSecureContext !== false,
    deviceMemoryGB: Number.isFinite(reportedMemory) && reportedMemory > 0 ? reportedMemory : null,
  };
}

/**
 * Ask the browser for a real adapter. navigator.gpu can exist even when the
 * browser cannot create an adapter (blocked GPU, unsupported device/driver,
 * iframe policy, or disabled hardware acceleration).
 */
export async function probeWebGPUAdapter(
  navigatorLike = globalThis.navigator,
  environment = globalThis,
  { timeoutMs = 6000, powerPreference = 'low-power' } = {}
) {
  const capabilities = inspectDeviceCapabilities(navigatorLike, environment);
  if (!capabilities.secureContext) {
    return { available: false, adapter: null, features: [], reason: 'WebGPU requires HTTPS or another secure context.' };
  }
  if (!capabilities.webgpu) {
    return { available: false, adapter: null, features: [], reason: 'This browser does not expose the WebGPU API.' };
  }

  let timer;
  try {
    const request = navigatorLike.gpu.requestAdapter({ powerPreference });
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('GPU adapter detection timed out.')), Math.max(500, timeoutMs));
    });
    const adapter = await Promise.race([request, timeout]);
    if (!adapter) {
      return {
        available: false,
        adapter: null,
        features: [],
        reason: 'The browser exposes WebGPU, but it could not create a compatible GPU adapter. Hardware acceleration may be disabled or blocked by browser or iframe policy.',
      };
    }
    return {
      available: true,
      adapter,
      features: Array.from(adapter.features || []),
      reason: '',
    };
  } catch (error) {
    return {
      available: false,
      adapter: null,
      features: [],
      reason: error?.message || 'The browser could not initialise WebGPU.',
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Recommend a safe first choice. Unknown memory is treated conservatively:
 * recommend Lite, but leave actual GPU feature and memory checks to activation.
 */
export function recommendModelTier(capabilities = {}) {
  if (!capabilities.webgpu) {
    return { tier: null, reason: 'This browser does not expose WebGPU; local WebLLM inference is unavailable.' };
  }
  if (capabilities.webgpuAdapterAvailable === false) {
    return { tier: null, reason: capabilities.webgpuReason || 'No usable WebGPU adapter was detected; use the configured server AI fallback.' };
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
  if (capabilities.webgpuAdapterAvailable === false) {
    return capabilities.webgpuReason || 'This browser did not provide a usable WebGPU adapter.';
  }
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
