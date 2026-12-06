# K2-X AI

A private knowledge assistant that answers from your own documents, cites its sources, learns from feedback, accepts taught facts, and can index GitHub repositories.

## Free online deployment: Cloudflare Workers + D1

The Cloudflare deployment uses:
- **Workers** for the API and application routing.
- **D1** for persistent SQLite-compatible knowledge storage.
- **Workers Static Assets** for the existing mobile-first HTML, CSS and JavaScript interface.

The Worker runtime does not run the legacy Express server or native `better-sqlite3` package. The Cloudflare adapter in `worker.js` implements the same browser API using D1. The original Node/Express server remains available for local development.

### 1. Create a Cloudflare account

Create an account at https://dash.cloudflare.com/sign-up. Choose the Free plan. This project does not require a credit card or a paid Worker plan.

### 2. Install Wrangler

Install Node.js 20 or newer on your computer, then in the repository folder run:

```bash
npm install
npx wrangler login
```

Wrangler opens a browser for Cloudflare authorization. No payment method is required for the Free plan.

### 3. Create the D1 database

```bash
npx wrangler d1 create k2-x
```

Cloudflare prints a database ID. Copy that ID into `wrangler.toml`, replacing `REPLACE_WITH_YOUR_D1_DATABASE_ID`.

### 4. Apply the database schema

```bash
npx wrangler d1 migrations apply k2-x --remote
```

This creates the knowledge, chunks, feedback, lessons, aliases and messages tables in your remote D1 database.

### 5. Set your private access key

Generate a long random password that you will keep safe, then run:

```bash
npx wrangler secret put K2X_ACCESS_KEY
```

Paste the key when Wrangler prompts you. The key is stored as an encrypted Worker secret, not in GitHub. The health endpoint remains public; other API endpoints require the key.

### 6. Deploy

```bash
npx wrangler deploy
```

Wrangler uploads the Worker and the contents of `public/` as static assets. It prints your live `workers.dev` URL.

Open that URL. The app will seed its starter knowledge automatically the first time an API endpoint is called. The existing browser UI stores your access key locally after you enter it.

### Updating the app

After pulling new repository changes:

```bash
npx wrangler deploy
```

If a future release adds a database migration, apply it first with:

```bash
npx wrangler d1 migrations apply k2-x --remote
```

### Free plan notes

- Workers Free has request, CPU and other usage limits. It is not an unlimited compute service.
- D1 stores data persistently; it is not an ephemeral local filesystem.
- D1 has per-database and daily read/write limits on the Free plan. Keep imports sensible and back up important knowledge regularly.
- The app's `/api/export` endpoint downloads a JSON backup containing knowledge, aliases and feedback. Store a copy somewhere safe.
- Do not commit access keys or GitHub tokens. Public GitHub imports do not need a token; private imports need a read-only token supplied for that request.
- Cloudflare can change plan allowances. Check the current limits at https://developers.cloudflare.com/workers/platform/pricing/ and https://developers.cloudflare.com/d1/platform/limits/.

## Deploy from the Cloudflare dashboard (no terminal)

You can deploy from a phone or browser using Cloudflare's GitHub integration:

1. In Cloudflare, open **Workers & Pages** and choose **Create application**.
2. Choose **GitHub**, authorize Cloudflare if asked, and select this repository.
3. Select the `cloudflare-free` branch. The Worker name must be exactly `k2-x`, matching `wrangler.toml`.
4. Before deploying, create a D1 database named `k2-x` from **Storage & databases → D1 SQL Database → Create database**.
5. Open the new D1 database's settings, copy its database ID, and replace `REPLACE_WITH_YOUR_D1_DATABASE_ID` in `wrangler.toml` on the `cloudflare-free` branch.
6. Open the D1 database's **Console** and run the complete SQL from `migrations/0001_init.sql`. This creates the tables used by K2-X.
7. In the Worker build configuration, use the repository root (no separate build command is required for the plain JavaScript Worker). Save and deploy.
8. After the first deployment, open the Worker → **Settings → Variables and Secrets**. Add a secret named `K2X_ACCESS_KEY` and choose a long password. Save it and redeploy if prompted.
9. Open the Worker `workers.dev` URL. Enter your access key when the app requests it.

Cloudflare's Git integration can automatically rebuild and deploy future commits to the connected branch. The Git integration setup is documented at https://developers.cloudflare.com/workers/ci-cd/builds/. D1 can also be created and managed from the dashboard: https://developers.cloudflare.com/d1/get-started/.

**Do not deploy before replacing the placeholder database ID and creating the D1 tables.** The Worker needs the `DB` binding and the schema before its API can work.

## Local Node.js development

The original Express + `better-sqlite3` server is retained for local development:

```bash
npm install
npm start
# open http://localhost:3000
```

The local database is created at `data/k2-x.db`. Run `npm test` for the existing Node API smoke tests.

## Features

- Extractive answers from your own knowledge base; no external LLM or AI API key.
- Source citations and confidence indicators.
- Hybrid term retrieval with stemming, phrase matching, trust weighting and learned boosts.
- Add, edit, search and delete knowledge documents.
- Teach exact question-and-answer pairs.
- Helpful/Wrong feedback and query aliases.
- GitHub repository import for public repositories and optional private-token imports.
- JSON knowledge export and restore-ready backup.
- Mobile-first web interface.

## Cloudflare project structure

```
worker.js                 Cloudflare Worker API and D1 adapter
wrangler.toml             Worker, static assets and D1 binding
migrations/0001_init.sql  D1 schema
public/                   Existing K2-X frontend
src/                      Original local Express/SQLite implementation
test/                     Original Node smoke tests
```

## API

The Cloudflare Worker preserves the frontend's API routes: `/api/health`, `/api/stats`, `/api/ask`, `/api/knowledge`, `/api/teach`, `/api/feedback`, `/api/aliases`, `/api/github/import`, `/api/github/repos`, `/api/messages/clear` and `/api/export`.

## Important design limitation

This version is a deterministic retrieval assistant, not a generative large language model. It does not independently reason like a hosted LLM. It retrieves and combines relevant text from the knowledge you provide, and refuses when it cannot find sufficient evidence.
