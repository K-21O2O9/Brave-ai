import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const provenance = JSON.parse(await readFile(path.join(root, "licenses/model-provenance.json"), "utf8"));
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const headers = { "user-agent": "K2-X-runtime-evidence/1.0 (+https://github.com/K-21O2O9/K2-X)" };
const fetchJson = async (url) => {
  const response = await fetch(url, { headers, redirect: "follow", signal: AbortSignal.timeout(90000) });
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}: ${(await response.text()).slice(0, 1200)}`);
  return response.json();
};
const fetchBytes = async (url) => {
  const response = await fetch(url, { headers, redirect: "follow", signal: AbortSignal.timeout(180000) });
  if (!response.ok) throw new Error(\`HTTP \${response.status} for \${url}\`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!bytes.length) throw new Error(\`Empty response for \${url}\`);
  return { bytes, finalUrl: response.url, contentType: response.headers.get("content-type") || null };
};

const collectModuleGraph = async (rootUrl) => {
  const allowedHosts = new Set(["esm.run", "esm.sh", "cdn.jsdelivr.net", "unpkg.com"]);
  const queue = [rootUrl];
  const seen = new Set();
  const modules = [];
  const unresolvedImports = [];
  let totalBytes = 0;
  while (queue.length && modules.length < 100) {
    const requestedUrl = queue.shift();
    if (seen.has(requestedUrl)) continue;
    seen.add(requestedUrl);
    const result = await fetchBytes(requestedUrl);
    const code = result.bytes.toString("utf8");
    modules.push({
      requestedUrl,
      resolvedUrl: result.finalUrl,
      contentType: result.contentType,
      bytes: result.bytes.length,
      sha256: sha256(result.bytes)
    });
    totalBytes += result.bytes.length;
    const specifiers = new Set();
    const patterns = [
      /\bfrom\s*["']([^"']+)["']/g,
      /\bimport\s*["']([^"']+)["']/g,
      /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g
    ];
    for (const pattern of patterns) {
      for (const match of code.matchAll(pattern)) specifiers.add(match[1]);
    }
    for (const specifier of specifiers) {
      let resolved;
      try { resolved = new URL(specifier, result.finalUrl); }
      catch { unresolvedImports.push({ from: result.finalUrl, specifier, reason: "unresolvable-specifier" }); continue; }
      if (!["https:", "http:"].includes(resolved.protocol) || !allowedHosts.has(resolved.hostname)) {
        unresolvedImports.push({ from: result.finalUrl, specifier, reason: "host-not-in-evidence-allowlist" });
        continue;
      }
      if (!seen.has(resolved.href)) queue.push(resolved.href);
    }
  }
  if (queue.length) unresolvedImports.push({ reason: "module-count-limit", remaining: queue.length });
  const sorted = modules.slice().sort((a,b) => a.resolvedUrl.localeCompare(b.resolvedUrl));
  return {
    rootUrl,
    complete: queue.length === 0 && unresolvedImports.length === 0,
    moduleCount: modules.length,
    totalBytes,
    graphSha256: sha256(JSON.stringify(sorted.map(({resolvedUrl,bytes,sha256}) => ({resolvedUrl,bytes,sha256})))),
    modules: sorted,
    unresolvedImports
  };
};

const output = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  method: "Hugging Face immutable revision tree metadata; LFS SHA-256 OIDs are used where published, otherwise bytes are fetched and hashed.",
  models: [],
  runtime: null,
  modelLibraries: null,
  limitations: [
    "File hashes prove byte identity only; they do not establish the licence of a converted model, conversion provenance, or permission to redistribute it.",
    "Hugging Face LFS OIDs are SHA-256 digests supplied by the immutable repository's Git LFS metadata.",
    "The WebLLM entry response and discovered HTTP(S) module imports are hashed; unresolved or non-allowlisted imports remain explicit in the module graph report.",
    "The model-library WASM files are pinned to an immutable binary repository commit and hashed, but the binary repository has no root licence file and the model-specific compiled-library terms remain under review."
  ]
};

for (const model of provenance.models || []) {
  const repoId = new URL(model.repository).pathname.replace(/^\//, "");
  const url = `https://huggingface.co/api/models/${repoId}/tree/${model.resolvedRevision}?recursive=true&expand=true`;
  const entries = await fetchJson(url);
  if (!Array.isArray(entries)) throw new Error(`Unexpected Hub tree response for ${model.tier}`);
  const files = [];
  for (const item of entries.filter((entry) => entry.type === "file").sort((a,b) => a.path.localeCompare(b.path))) {
    const lfsOid = item.lfs?.oid || item.lfs?.sha256 || null;
    let digest = lfsOid && /^[a-f0-9]{64}$/i.test(lfsOid) ? lfsOid.toLowerCase() : null;
    let evidence = digest ? "hugging-face-lfs-sha256" : "not-hashed";
    if (!digest && item.size <= 25 * 1024 * 1024) {
      const asset = await fetchBytes(`https://huggingface.co/${repoId}/resolve/${model.resolvedRevision}/${item.path}`);
      digest = sha256(asset.bytes);
      evidence = "downloaded-byte-sha256";
    }
    files.push({
      path: item.path,
      size: Number(item.size || 0),
      sha256: digest,
      evidence,
      gitBlobId: item.oid || null
    });
  }
  const manifestPayload = files.map(({path,size,sha256}) => ({path,size,sha256}));
  const complete = files.length > 0 && files.every((file) => /^[a-f0-9]{64}$/i.test(file.sha256 || ""));
  output.models.push({
    tier: model.tier,
    repository: model.repository,
    revision: model.resolvedRevision,
    fileCount: files.length,
    totalBytes: files.reduce((sum,file) => sum + file.size, 0),
    fileManifestSha256: complete ? sha256(JSON.stringify(manifestPayload)) : null,
    complete,
    files
  });
  console.log(`${model.tier}: ${files.length} files; complete SHA-256 manifest: ${complete}`);
}

const binaryRevision = "5b7251f3bdce957be2a7bf73a6f6c560d9874df4";
const binaryBase = `https://raw.githubusercontent.com/mlc-ai/binary-mlc-llm-libs/${binaryRevision}/web-llm-models/v0_2_87/base/`;
const libraryFiles = [
  { tier: "Lite", file: "SmolLM2-360M-Instruct-q4f32_1_cs1k-webgpu.wasm" },
  { tier: "Standard", file: "SmolLM2-1.7B-Instruct-q4f16_1_cs1k-webgpu.wasm" },
  { tier: "Pro", file: "Llama-3_1-8B-Instruct-q4f16_1_cs1k-webgpu.wasm" }
];
const libraries = [];
for (const item of libraryFiles) {
  const url = binaryBase + item.file;
  const asset = await fetchBytes(url);
  libraries.push({
    tier: item.tier,
    file: item.file,
    requestedUrl: url,
    resolvedUrl: asset.finalUrl,
    bytes: asset.bytes.length,
    sha256: sha256(asset.bytes)
  });
}
output.modelLibraries = {
  repository: "https://github.com/mlc-ai/binary-mlc-llm-libs",
  revision: binaryRevision,
  modelVersionDirectory: "v0_2_87/base",
  fileCount: libraries.length,
  manifestSha256: sha256(JSON.stringify(libraries.map(({tier,file,bytes,sha256}) => ({tier,file,bytes,sha256})))),
  files: libraries,
  licenceNote: "The binary repository has no root LICENSE file in the inspected revision. These model-specific compiled libraries must be reviewed with the corresponding model and MLC/WebLLM terms; hashing is not licence clearance."
};

const runtimeUrl = "https://esm.run/@mlc-ai/web-llm@0.2.89";
const runtime = await fetchBytes(runtimeUrl);
const runtimeModuleGraph = await collectModuleGraph(runtimeUrl);
output.runtime = {
  requestedUrl: runtimeUrl,
  resolvedUrl: runtime.finalUrl,
  contentType: runtime.contentType,
  bytes: runtime.bytes.length,
  sha256: sha256(runtime.bytes),
  moduleGraph: runtimeModuleGraph,
  scope: "entry response and discovered HTTP(S) module imports; unresolved specifiers remain explicit"
};

await mkdir(path.join(root, "licenses"), { recursive: true });
await writeFile(path.join(root, "licenses/runtime-asset-hashes.json"), JSON.stringify(output, null, 2) + "\n");
console.log("Wrote licenses/runtime-asset-hashes.json");
