import { WebWorkerMLCEngineHandler } from "https://esm.run/@mlc-ai/web-llm@0.2.89";

let progressPort = null;
let requestId = 0;
const originalFetch = globalThis.fetch.bind(globalThis);

function sendProgress(data) {
  try { progressPort?.postMessage(data); } catch (_) {}
}

function resourceName(rawUrl) {
  try {
    const url = new URL(rawUrl);
    const file = url.pathname.split("/").filter(Boolean).pop();
    return file || url.hostname;
  } catch (_) {
    return "model resource";
  }
}

// Measure bytes actually arriving from the model/CDN servers. WebLLM's own
// initialization callback is also forwarded; this supplements it during
// early config/WASM downloads where WebLLM may not yet emit a percentage.
globalThis.fetch = async function monitoredFetch(input, init) {
  const rawUrl = typeof input === "string" ? input : (input?.url || "");
  const method = String(init?.method || input?.method || "GET").toUpperCase();
  let response;

  try {
    response = await originalFetch(input, init);
  } catch (error) {
    sendProgress({
      kind: "fetch-error",
      url: rawUrl,
      resource: resourceName(rawUrl),
      message: error?.message || "Network request failed."
    });
    throw error;
  }

  if (method !== "GET" || !response.ok || !response.body || response.type === "opaque") {
    return response;
  }

  const id = ++requestId;
  const resource = resourceName(response.url || rawUrl);
  const total = Number(response.headers.get("content-length")) || 0;
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  const reader = response.body.getReader();
  let loaded = 0;

  sendProgress({ kind: "fetch-start", id, resource, total });

  const body = new ReadableStream({
    async pull(controller) {
      try {
        const result = await reader.read();
        if (result.done) {
          sendProgress({ kind: "fetch-complete", id, resource, loaded, total });
          controller.close();
          return;
        }
        loaded += result.value.byteLength;
        sendProgress({ kind: "fetch-progress", id, resource, loaded, total });
        controller.enqueue(result.value);
      } catch (error) {
        sendProgress({
          kind: "fetch-error",
          id,
          resource,
          message: error?.message || "Model file download failed."
        });
        controller.error(error);
      }
    },
    cancel(reason) {
      return reader.cancel(reason);
    }
  });

  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
};

const handler = new WebWorkerMLCEngineHandler();

self.onmessage = (event) => {
  if (event.data?.kind === "K2X_ATTACH_PROGRESS_PORT" && event.ports?.[0]) {
    progressPort = event.ports[0];
    progressPort.start?.();
    return;
  }
  handler.onmessage(event);
};
