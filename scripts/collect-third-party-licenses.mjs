import { readdir, readFile, mkdir, writeFile, copyFile, rm } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const modulesRoot = path.join(root, "node_modules");
const outputDir = path.join(root, "public", "third-party-licenses");
const fallbackRoot = path.join(root, "licenses", "fallback");
const fallbackManifestPath = path.join(fallbackRoot, "provenance.json");
const packages = new Map();

function safeName(value) {
  const slug = String(value).replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 100) || "package";
  const digest = createHash("sha256").update(String(value)).digest("hex").slice(0, 10);
  return slug + "-" + digest;
}
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[ch]);
}
async function noticeFiles(dir) {
  try {
    return (await readdir(dir, { withFileTypes: true }))
      .filter((entry) => entry.isFile() && /^(?:licen[cs]e|copying|notice)(?:[._-].*)?$/i.test(entry.name))
      .map((entry) => entry.name).sort();
  } catch { return []; }
}
async function addPackage(dir) {
  try {
    const manifest = JSON.parse(await readFile(path.join(dir, "package.json"), "utf8"));
    if (!manifest.name || !manifest.version) return;
    const key = manifest.name + "@" + manifest.version;
    if (!packages.has(key)) packages.set(key, { key, dir, manifest });
  } catch { /* not an installed npm package */ }
}
async function scanNodeModules(dir) {
  let entries;
  try { entries = await readdir(dir, { withFileTypes: true }); } catch { return; }
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name === ".bin" || entry.name.startsWith(".")) continue;
    const packageOrScope = path.join(dir, entry.name);
    if (entry.name.startsWith("@")) {
      let scoped;
      try { scoped = await readdir(packageOrScope, { withFileTypes: true }); } catch { continue; }
      for (const child of scoped) {
        if (!child.isDirectory()) continue;
        const packageDir = path.join(packageOrScope, child.name);
        await addPackage(packageDir);
        await scanNodeModules(path.join(packageDir, "node_modules"));
      }
    } else {
      await addPackage(packageOrScope);
      await scanNodeModules(path.join(packageOrScope, "node_modules"));
    }
  }
}
await scanNodeModules(modulesRoot);
const records = [...packages.values()].sort((a, b) => a.key.localeCompare(b.key));
await rm(outputDir, { recursive: true, force: true });
await mkdir(outputDir, { recursive: true });
let fallbackManifest = {};
try { fallbackManifest = JSON.parse(await readFile(fallbackManifestPath, "utf8")); } catch { fallbackManifest = {}; }
const missing = [];
const sections = [];
const markdown = [
  "# K2-X — Generated Third-Party Licence Texts", "",
  "> Generated from the exact installed npm package tree. Licence text presence does not establish provenance, satisfy every condition or grant rights beyond the licence.",
  "", "Generated: " + new Date().toISOString(),
  "Installed package versions scanned: " + records.length, ""
];
for (const item of records) {
  const { manifest, dir, key } = item;
  const declared = typeof manifest.license === "string" ? manifest.license :
    Array.isArray(manifest.licenses) ? manifest.licenses.map((v) => v?.type || "unspecified").join(" OR ") : "Not declared in package.json";
  const folder = safeName(key);
  const sourceFiles = await noticeFiles(dir);
  const copied = [];
  let noticeSource = "package";
  if (!sourceFiles.length && fallbackManifest[key]) {
    const record = fallbackManifest[key];
    const fallbackPath = path.resolve(root, record.path || "");
    const safeFallbackRoot = path.resolve(fallbackRoot) + path.sep;
    if (!fallbackPath.startsWith(safeFallbackRoot)) throw new Error("Fallback licence path escapes licenses/fallback: " + key);
    await mkdir(path.join(outputDir, folder), { recursive: true });
    const filename = path.basename(fallbackPath);
    await copyFile(fallbackPath, path.join(outputDir, folder, filename));
    copied.push({ filename, href: "/third-party-licenses/" + encodeURIComponent(folder) + "/" + encodeURIComponent(filename) });
    noticeSource = fallbackManifest[key].evidence_level === "provisional" ? "provisional fallback" : fallbackManifest[key].evidence_level === "documented" ? "documented fallback" : (fallbackManifest[key].source_ref && fallbackManifest[key].github_blob_sha ? "upstream copy — source evidence recorded" : "upstream copy — provenance review required");
  }
  if (sourceFiles.length) await mkdir(path.join(outputDir, folder), { recursive: true });
  for (const filename of sourceFiles) {
    await copyFile(path.join(dir, filename), path.join(outputDir, folder, filename));
    copied.push({ filename, href: "/third-party-licenses/" + encodeURIComponent(folder) + "/" + encodeURIComponent(filename) });
  }
  if (!copied.length) missing.push(key);
  const homepage = typeof manifest.homepage === "string" && /^https?:\/\//i.test(manifest.homepage) ? manifest.homepage : "";
  const links = copied.map(f => '<a href="' + escapeHtml(f.href) + '">' + escapeHtml(f.filename) + "</a>").join(" · ");
  sections.push(
    '<section class="pkg"><h2>' + escapeHtml(manifest.name) + ' <small>' + escapeHtml(manifest.version) + "</small></h2>" +
    '<p class="summary-meta"><span class="badge ' + (copied.length && noticeSource !== "provisional fallback" ? "ok" : "missing") + '">' +
    (copied.length ? (noticeSource === "provisional fallback" ? "PROVISIONAL — not cleared" : noticeSource === "documented fallback" ? "documented fallback notice" : noticeSource === "upstream copy — source evidence recorded" ? "upstream copy — source evidence recorded" : noticeSource === "upstream copy — provenance review required" ? "upstream copy — provenance review required" : "package licence file copied") : "no licence file found — manual review") + "</span><span>declared: " + escapeHtml(declared) + "</span></p>" +
    (homepage ? '<p><strong>Upstream:</strong> <a href="' + escapeHtml(homepage) + '" rel="noopener noreferrer">' + escapeHtml(homepage) + "</a></p>" : "") +
    (copied.length ? "<p><strong>Copied notice:</strong> " + links + "</p>" :
      '<p class="notice">No matching licence/notice file was found. Manual provenance and licence review is required; do not assume the package is unlicensed or approved.</p>') + "</section>"
  );
  markdown.push("## " + key, "", "- Declared licence: " + declared,
    "- Homepage: " + (homepage || "Not declared"),
    "- Notice source: " + noticeSource,
    ...(noticeSource !== "package" ? ["- Upstream/evidence source: " + fallbackManifest[key].source, ...(fallbackManifest[key].github_blob_sha ? ["- Upstream Git blob SHA: " + fallbackManifest[key].github_blob_sha] : []), ...(fallbackManifest[key].basis ? ["- Evidence basis: " + fallbackManifest[key].basis] : [])] : []),
    "- Copied notice files: " + (copied.length ? copied.map(f => f.filename).join(", ") : "NONE — manual review required"), "");
}
markdown.push("## Packages requiring manual review", "", ...(missing.length ? missing.map(v => "- " + v) : ["- No installed package lacked a matching notice file in this scan."]), "",
  "## Scope and limitations", "",
  "- Scans installed npm packages, including nested dependencies below package-local node_modules folders.",
  "- Does not clear model weights, CDN assets, fonts, icons, OCR data, datasets, patents, trademarks or user content.",
  "- Read each exact licence and meet its attribution, source, notice and distribution conditions.",
  "- Rerun after every dependency or bundled-code change.", "");
const page = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="color-scheme" content="dark light"><title>K2-X — Installed Third-Party Licence Texts</title><link rel="stylesheet" href="/legal.css"></head>
<body><main><nav class="legal-bar" aria-label="Legal documents"><a href="/">K2-X</a><a href="/terms.html">Terms</a><a href="/privacy.html">Privacy</a><a href="/third-party-notices.html">Notices</a></nav>
<h1>Installed Third-Party Licence Texts</h1>
<p class="notice"><strong>Evidence register, not legal clearance.</strong> Generated from the exact installed npm dependency tree at build time. Package-supplied notice files are copied unchanged. Missing files remain flagged for review.</p>
<p class="meta"><strong>Generated:</strong> ${escapeHtml(new Date().toISOString())}<br><strong>Installed package versions:</strong> ${records.length}<br><strong>Missing notice files:</strong> ${missing.length}</p>
${sections.join("\n")}
<h2>Scope limits</h2><p>This scan does not clear model weights, external fonts/icons, OCR data, CDN assets, datasets, trademarks or user-uploaded content. Review <a href="/third-party-notices.html">Third-party Notices</a> and the repository release checklist.</p>
</main></body></html>`;
await writeFile(path.join(root, "THIRD_PARTY_LICENSES.md"), markdown.join("\n"), "utf8");
await writeFile(path.join(root, "public", "third-party-licenses.html"), page, "utf8");
console.log("Generated K2-X licence register for " + records.length + " installed package versions; " + missing.length + " need manual licence-file review.");
if (missing.length) console.log("Packages requiring manual review: " + missing.join(", "));
