// GitHub connector. Public repositories need NO token and NO API key.
// A personal access token is optional and only required for private repos.

const API = 'https://api.github.com';

const TEXT_EXTENSIONS = new Set([
  'js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'json', 'md', 'mdx', 'txt', 'py', 'rb', 'go', 'rs', 'java',
  'kt', 'c', 'h', 'cpp', 'hpp', 'cs', 'php', 'sh', 'bash', 'zsh', 'yml', 'yaml', 'toml', 'ini',
  'cfg', 'sql', 'html', 'css', 'scss', 'sass', 'less', 'vue', 'svelte', 'astro', 'graphql', 'gql',
  'env.example', 'dockerfile', 'makefile', 'gitignore', 'lock', 'proto', 'swift', 'dart', 'lua', 'r',
]);

const SKIP_PATH = /(^|\/)(node_modules|\.git|dist|build|out|vendor|\.next|coverage|__pycache__|\.venv|venv|target|licenses|package-lock\.json|yarn\.lock|pnpm-lock\.yaml)(\/|$)/i;

const MAX_FILE_BYTES = 200_000;

function headers(token) {
  const h = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'k2-x',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

export function parseRepoInput(input) {
  const raw = String(input || '').trim();
  if (!raw) throw new Error('Repository is required');
  let cleaned = raw
    .replace(/^git@github\.com:/, '')
    .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
    .replace(/\.git$/, '')
    .replace(/\/+$/, '');
  const [owner, repo] = cleaned.split('/');
  if (!owner || !repo) throw new Error('Use the form owner/repository, for example octocat/Hello-World');
  return { owner, repo };
}

async function ghJson(url, token) {
  const res = await fetch(url, { headers: headers(token) });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    let detail = body.slice(0, 300);
    try {
      detail = JSON.parse(body).message || detail;
    } catch {
      /* keep raw */
    }
    if (res.status === 404) {
      throw new Error(
        `Repository not found (or it is private). Check the name, or add a GitHub token for private repos. (${detail})`
      );
    }
    if (res.status === 403 || res.status === 429) {
      throw new Error(
        `GitHub rate limit reached for unauthenticated requests. Wait a few minutes, or supply a GitHub token. (${detail})`
      );
    }
    throw new Error(`GitHub API error ${res.status}: ${detail}`);
  }
  return res.json();
}

const EXTENSIONLESS_DOCS = /^(readme|license|licence|changelog|authors|contributors|notice|copying|dockerfile|makefile|procfile|gemfile|rakefile)$/i;

function looksTextual(pathname) {
  if (SKIP_PATH.test(pathname)) return false;\n  if (/^(third.party|privacy|terms|acceptable.use|legal.release|copyright|security|license|licence)/i.test(base)) return false;
  const base = pathname.split('/').pop() || '';
  const lower = base.toLowerCase();
  if (lower.startsWith('.env')) return false; // never ingest secrets
  if (/^(third.party|privacy|terms|acceptable.use|legal.release|copyright|security|license|licence)/i.test(base)) return false;\n  if (EXTENSIONLESS_DOCS.test(base)) return true;
  if (lower.endsWith('.min.js') || lower.endsWith('.map')) return false;
  const ext = lower.includes('.') ? lower.split('.').pop() : '';
  return TEXT_EXTENSIONS.has(ext);
}

function fileNameTitle(pathname) {
  return pathname.split('/').pop() || pathname;
}

/**
 * Fetch repo files and return knowledge documents ready for the database.
 */
export async function fetchRepoDocs({ repo, branch, token, maxFiles = 40 }) {
  const { owner, repo: name } = parseRepoInput(repo);
  const limit = Math.max(1, Math.min(Number(maxFiles) || 40, 150));

  const meta = await ghJson(`${API}/repos/${owner}/${name}`, token);
  const selectedBranch = String(branch || meta.default_branch || 'main');
  const tree = await ghJson(
    `${API}/repos/${owner}/${name}/git/trees/${encodeURIComponent(selectedBranch)}?recursive=1`,
    token
  );

  if (!tree || !Array.isArray(tree.tree)) throw new Error('Could not read the repository file tree');

  let blobs = tree.tree
    .filter((entry) => entry.type === 'blob' && looksTextual(entry.path) && (entry.size || 0) <= MAX_FILE_BYTES)
    .sort((a, b) => {
      // README and docs first, then smaller files, for a useful first pass.
      const rank = (p) => (/readme/i.test(p) ? 0 : /\.(md|mdx|txt)$/i.test(p) ? 1 : 2);
      return rank(a.path) - rank(b.path) || (a.size || 0) - (b.size || 0);
    });

  const truncated = blobs.length > limit || tree.truncated === true;
  blobs = blobs.slice(0, limit);

  const docs = [];
  for (const blob of blobs) {
    const rawUrl = `https://raw.githubusercontent.com/${owner}/${name}/${encodeURIComponent(
      selectedBranch
    )}/${blob.path.split('/').map(encodeURIComponent).join('/')}`;
    const res = await fetch(rawUrl, { headers: { 'User-Agent': 'k2-x' } });
    if (!res.ok) continue;
    const content = await res.text();
    if (!content.trim() || content.length > MAX_FILE_BYTES * 2) continue;
    docs.push({
      title: `${name}/${blob.path}`,
      source: `github:${owner}/${name}/${selectedBranch}/${blob.path}`,
      kind: 'code',
      content: `Repository: ${owner}/${name}\nFile: ${blob.path}\nBranch: ${selectedBranch}\n\n${content}`,
      trust: 1.1,
      meta: { path: blob.path, size: content.length },
    });
  }

  return {
    owner,
    repo: name,
    branch: selectedBranch,
    defaultBranch: meta.default_branch,
    matchedFiles: tree.tree.filter((e) => e.type === 'blob').length,
    imported: docs.length,
    truncated,
    docs,
  };
}

export { fileNameTitle, looksTextual };
