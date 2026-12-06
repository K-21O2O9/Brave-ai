# K2-X AI

A private, single-user AI assistant by K210209 Studios. Gemini and Groq provide natural-language reasoning and original writing; Neon stores your knowledge, memory, lessons and indexed GitHub repositories.

**Hosting: Render. Database: Neon PostgreSQL. No Cloudflare, no SQLite, and no Render disk required.**

## Features
- Hybrid BM25 retrieval with phrase matching, aliases, trust weights and learned feedback.
- Generative reasoning through Gemini and Groq, with automatic provider fallback.
- Retrieval-augmented answers that use relevant knowledge and ignore unrelated files.
- Original reports, essays, letters, study notes and guides.
- PDF, Markdown and plain-text document exports with K210209 Studios branding.
- Add, edit, delete, teach and export knowledge.
- Import public or private GitHub repositories.
- Mobile-first Ask, Create, Knowledge, GitHub and Learn workspaces.

## Run locally
Node.js 20 or newer is required.
```bash
npm install
cp .env.example .env
npm start
```
Set `DATABASE_URL` in `.env` to your **pooled** Neon connection string. K2-X creates its PostgreSQL tables on startup and seeds five starter documents when the knowledge table is empty.

## Deploy on Render
1. Connect this GitHub repository to a Render Web Service or use the included Blueprint.
2. Build command: `npm install`; start command: `npm start`.
3. Set these environment variables in Render:
   - `DATABASE_URL`: Neon pooled PostgreSQL connection string. Store as a secret; never commit it.
   - `K2X_ACCESS_KEY`: long random value to protect the app.
   - `K2X_AUTO_SEED`: `true` to seed an empty database.
   - `GEMINI_API_KEY`: your Gemini API key (recommended primary model; default `gemini-3.8-flash`).
   - `GROQ_API_KEY`: your Groq API key (automatic fallback; default `openai/gpt-oss-120b`).
   - `AI_PROVIDER`: `auto`, `gemini` or `groq` (default `auto`).
   - `GEMINI_MODEL` / `GROQ_MODEL`: optional model overrides.
   - `NODE_ENV`: `production`.

The included `render.yaml` declares `DATABASE_URL` as a secret input and generates an access key. No Render disk is configured: Neon stores data independently of Render deploys and restarts.

## Generative AI
K2-X keeps provider credentials on the server. Add `GEMINI_API_KEY` and/or `GROQ_API_KEY` in Render → your K2-X service → Environment. Never paste keys into the browser, GitHub source, or a public issue. In `auto` mode, K2-X tries Gemini first and falls back to Groq if the first provider is unavailable. The health endpoint reports which provider is configured, never the secret.

Without either key, K2-X can still retrieve and quote stored knowledge, but original generative writing is unavailable.

## Database
K2-X uses the existing Neon production branch and the PostgreSQL `pg` driver. Its schema is initialized automatically:
- `knowledge` and `chunks`
- `feedback` and `lessons`
- `aliases`
- `messages`

Use the pooled connection string. Never place database credentials in source files, GitHub commits, or this README.

## API
| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Liveness check |
| GET | `/api/stats` | Knowledge and learning counts |
| POST | `/api/ask` | Ask a question or generate a document |\n| POST | `/api/document/pdf` | Export a generated document as a branded PDF |
| GET/POST | `/api/knowledge` | List/search or add documents |
| GET/PATCH/DELETE | `/api/knowledge/:id` | Read, edit or delete a document |
| POST | `/api/teach` | Teach K2-X a fact |
| POST | `/api/feedback` | Record feedback |
| GET/POST/DELETE | `/api/aliases` | Manage query aliases |
| POST | `/api/github/import` | Import a GitHub repository |
| GET | `/api/github/repos` | List indexed repositories |
| GET | `/api/export` | Download a JSON backup |

When `K2X_ACCESS_KEY` is set, send it in the `x-k2-x-key` header.

## Tests
Set `TEST_DATABASE_URL` to a **separate disposable Neon test branch** before running `npm test`. The smoke test writes test data; never point it at production.

## Accuracy
K2-X uses a generative model for natural-language answers and original documents. Retrieved repository and user knowledge is supplied only when it is relevant. For project-specific questions, the model is instructed not to invent unsupported implementation details. General educational and writing requests can use the model's learned knowledge. Sources are shown separately from generated content.
