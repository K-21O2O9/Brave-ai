# Raven AI

A private AI that answers from **your own database**, shows its sources, learns from your feedback, and
can index your GitHub repositories. **No API keys and no external AI service**: retrieval and answering
run locally inside the app with plain code.

Built to be hosted on **Render** as one Node web service.

---

## What it does

| Feature | How it works |
| --- | --- |
| Answers questions from your data | Hybrid retrieval: BM25 term scoring, exact-phrase matching, title/source matching, trust weights, and chunked documents stored in SQLite |
| Stays accurate | Answers are extracted from retrieved sentences only, with a confidence score and sources. If the best passage does not cover enough of the question, Raven says "not in my knowledge base" instead of guessing |
| Learns | Thumbs up / down permanently boosts or demotes the exact source used, and records a lesson so a similar question prefers that source next time. Taught facts are stored at high trust. Query aliases teach your wording |
| Connects to GitHub | Imports a repo's code, docs and config via the public GitHub API (no token for public repos) and answers questions with file citations |
| Hosts on Render | `render.yaml` included: build `npm install`, start `npm start`, health check `/api/health`, persistent disk at `/var/data` |
| Mobile-first UI | Dark chat interface sized for phone screens (tested layout at 360 px wide), 4 tabs |

## Quick start (local)

```bash
npm install
npm start
# open http://localhost:3000
```

The database is created automatically at `data/raven.db` and seeded with five starter documents that
explain Raven itself, so the chat works immediately.

Optional `.env` (copy from `.env.example`):

```
PORT=3000
DATABASE_PATH=./data/raven.db
RAVEN_ACCESS_KEY=
RAVEN_AUTO_SEED=true
```

`RAVEN_ACCESS_KEY` is an app lock, not an AI key. Set any long random string and the browser asks for it
once; every API call then sends it in the `x-raven-key` header. Leave it empty for local use.

## Deploy on Render

### Option A - Blueprint (recommended)

1. Push this folder to a GitHub repository.
2. In Render: **New +** -> **Blueprint**, pick the repo. Render reads `render.yaml`.
3. Deploy. Render generates `RAVEN_ACCESS_KEY` for you; copy its value from the service's Environment tab.
4. Open the Render URL on your phone, paste the access key when prompted.

### Option B - Manual web service

1. **New +** -> **Web Service**, pick the repo.
2. Runtime: Node. Build command: `npm install`. Start command: `npm start`.
3. Environment variables:
   - `RAVEN_ACCESS_KEY` = a long random string (locks the app)
   - `DATABASE_PATH` = `/var/data/raven.db`
   - `NODE_ENV` = `production`
4. Add a **Disk**: mount path `/var/data`, 1 GB. (Render disks need a paid instance type.)

### About persistence

Free Render web services have an **ephemeral filesystem**: the SQLite database resets on every deploy or
restart. For permanent knowledge, use the paid instance + disk above. Either way you can download a full
JSON backup from `/api/export` at any time. Re-import your knowledge after a reset, or keep the disk.

No secrets are needed in the project. Do not commit `.env` (already in `.gitignore`).

## Use it

### Ask
Type a question. Raven replies with the answer, a match percentage, and the documents it used. Buttons
under each answer: **Helpful**, **Wrong** (both train the ranking), and **Teach Raven**.

### Knowledge
Add a title, a source label, and the text. Files `.txt .md .csv .json .yml .yaml` can be loaded and
reviewed before saving. Documents are chunked automatically; each chunk is searchable immediately.

Tip: short factual documents retrieve better than one huge file.

### GitHub
Enter `owner/repo` (or paste the repo URL), press **Import repository**. Public repos need no token.
Default limit is 40 files per import (raise to 150). README and docs are prioritized.

Private repos: expand "Private repository", paste a read-only personal access token for that request.
The token is never written to the database. Unauthenticated GitHub API use is limited to 60 requests per
hour; if you hit the limit, wait a few minutes.

Re-importing a repo replaces its previously indexed files (matched by source path).

### Learn
- **Teach Raven** stores a question + answer at high trust. Tick the alias box to also learn the wording.
- **Query aliases**: if you say "deploy" and your docs say "release pipeline", add that mapping and Raven
  searches both.
- **Learning stats**: documents, chunks, sources, helpful votes, lessons, aliases.
- **Download backup**: full JSON export of knowledge, aliases and feedback.

## API (all JSON)

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Liveness (no key needed) |
| GET | `/api/stats` | Counts and database path |
| POST | `/api/ask` | `{ question }` -> answer, sources, confidence |
| GET | `/api/knowledge?q=&limit=&offset=` | List / search documents |
| POST | `/api/knowledge` | `{ title, source, content }` (or `{ documents: [...] }`) |
| PATCH | `/api/knowledge/:id` | `{ title?, content?, trust? }` |
| DELETE | `/api/knowledge/:id` | Remove a document |
| POST | `/api/teach` | `{ question, answer, alias? }` |
| POST | `/api/feedback` | `{ question, chunkId, verdict: "up"\|"down" }` |
| GET/POST/DELETE | `/api/aliases` | Learned query expansions |
| POST | `/api/github/import` | `{ repo, branch?, maxFiles?, token? }` |
| GET | `/api/github/repos` | Imported repos |
| GET | `/api/export` | JSON backup |

Add `x-raven-key: <RAVEN_ACCESS_KEY>` to every request when the lock is enabled.

## How accuracy works (no hallucination)

1. Your question is tokenized and stemmed; aliases expand it.
2. Every chunk is scored with BM25 + phrase bonus + title bonus + trust + learned boost + past lessons.
3. The best passable chunk must contain enough of the question's words (about a third) to count as
   coverage. Otherwise Raven refuses to answer and offers to learn.
4. The reply is built from the highest-scoring sentences of the top passages. No sentence is generated
   that was not in your data.
5. Sources are listed with a relevance percentage and a chunk id, so feedback targets exactly the
   passage used.

## Project structure

```
raven-ai/
  src/
    server.js      entry point, .env loader, graceful shutdown
    app.js         Express app and API routes
    db.js          SQLite schema and data access
    retrieval.js   hybrid BM25 / phrase / learned retrieval
    answer.js      extractive answering + refusal logic
    github.js      GitHub repo import
    text.js        tokenizer, stemmer, chunker
  public/          mobile-first UI (no build step)
  test/smoke.mjs   end-to-end API test
  render.yaml      Render blueprint
```

## Tests

```bash
npm test
```

Runs a real server on port 3999 against a temporary database and checks: access-key lock, grounded
answers with citations, refusal on unknown questions, adding and retrieving knowledge, learning boosts,
teaching, aliases, deletion, export, and static UI serving.

## Limits (by design)

- No external LLM, so answers are extractive: Raven quotes and stitches your documents rather than
  paraphrasing freely. That is what keeps it accurate and key-free.
- Same-language matching; English stemming is built in.
- Large repos: raise `maxFiles` or import the subset you care about.
- One shared knowledge base (single-user app). The access key keeps it private.
