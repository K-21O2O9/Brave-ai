# K2-X AI

A private, single-user knowledge assistant that answers from your documents, cites its sources, learns from feedback, and indexes GitHub repositories.

**Hosting: Render. Database: Neon PostgreSQL. No Cloudflare, no SQLite, and no Render disk required.**

## Features
- Hybrid BM25 retrieval with phrase matching, aliases, trust weights and learned feedback.
- Grounded extractive answers with source citations and refusal when evidence is missing.
- Add, edit, delete, teach and export knowledge.
- Import public or private GitHub repositories.
- Mobile-first chat, knowledge, GitHub and learning tabs.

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
   - `NODE_ENV`: `production`.

The included `render.yaml` declares `DATABASE_URL` as a secret input and generates an access key. No Render disk is configured: Neon stores data independently of Render deploys and restarts.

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
| POST | `/api/ask` | Ask a question |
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
K2-X does not call an external language model. It retrieves relevant passages, scores their coverage, and composes answers from source sentences. If evidence is insufficient, it refuses rather than inventing an answer.
