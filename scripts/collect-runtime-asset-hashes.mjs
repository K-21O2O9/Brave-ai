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
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!bytes.length) throw new Error(`Empty response for ${url}`);
  return { bytes, finalUrl: response.url, contentType: response.headers.get("content-type") || null };
};

const output = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  method: "Hugging Face immutable revision tree metadata; LFS SHA-256 OIDs are used where published, otherwise bytes are fetched and hashed.",
  models: [],
  runtime: null,
  limitations: [
    "File hashes prove byte identity only; they do not establish the licence of a converted model, conversion provenance, or permission to redistribute it.",
    "Hugging Face LFS OIDs are SHA-256 digests supplied by the immutable repository's Git LFS metadata.",
    "The runtime entry hashes the resolved esm.run entry response only; it does not attest to every transitive runtime dependency or the browser's actual response."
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

const runtimeUrl = "https://esm.run/@mlc-ai/web-llm@0.2.89";
const runtime = await fetchBytes(runtimeUrl);
output.runtime = {
  requestedUrl: runtimeUrl,
  resolvedUrl: runtime.finalUrl,
  contentType: runtime.contentType,
  bytes: runtime.bytes.length,
  sha256: sha256(runtime.bytes),
  scope: "entry response only; transitive module graph not covered"
};

await mkdir(path.join(root, "licenses"), { recursive: true });
await writeFile(path.join(root, "licenses/runtime-asset-hashes.json"), JSON.stringify(output, null, 2) + "\n");
console.log("Wrote licenses/runtime-asset-hashes.json");
