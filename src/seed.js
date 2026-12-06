import fs from 'node:fs';
import path from 'node:path';

const envFile=path.join(process.cwd(),'.env');
if(fs.existsSync(envFile)){
  for(const line of fs.readFileSync(envFile,'utf8').split(/\r?\n/)){
    const match=line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/);
    if(match&&process.env[match[1]]===undefined)process.env[match[1]]=match[2].replace(/^['\"]|['\"]$/g,'');
  }
}
const { addKnowledge, db, initializeDatabase } = await import('./db.js');

const DOCS = [
  {
    title: 'What K2-X AI is',
    source: 'manual:about',
    kind: 'note',
    trust: 1.4,
    content: `K2-X AI is a private, self-hosted AI assistant. It answers questions only from the
knowledge stored in its own database. It does not call any external AI model and it does not need an
API key. Every answer is extracted from your documents and comes with the sources it used, so you can
check it.

K2-X AI runs as a Node.js web app with an Express server and a Neon PostgreSQL database. The chat interface,
knowledge manager, GitHub importer and teaching tools all live in the same app, so it can be hosted on
one Render web service.

K2-X AI has four parts. The knowledge base is the single source of truth: documents, notes, code files
and taught answers. The retrieval engine finds the most relevant passages using BM25 term scoring,
exact phrase matching, title and source matching, trust weights and learned feedback. The answer
composer builds a reply from the retrieved sentences only and lists its sources with a match percentage.
The learning loop stores your thumbs up, thumbs down, taught facts and query aliases so future answers
get better.`,
  },
  {
    title: 'How K2-X AI keeps answers accurate',
    source: 'manual:how-it-works',
    kind: 'note',
    trust: 1.3,
    content: `K2-X AI is built to be accurate rather than confident. It answers only from retrieved
passages in its database. If the best passage covers less than about a third of the words in your
question, K2-X refuses to answer and says the information is not in the knowledge base. It never
invents facts, because there is no generative model guessing an answer.

Every reply lists its sources with a title, a source path and a relevance percentage. Each source has a
chunk id, so the thumbs up and thumbs down buttons can reward or penalize exactly the passage that was
used. Confidence is calculated from how much of the question the best passage covers plus how strongly it
ranks against other passages.

To improve accuracy, add focused documents rather than one huge file. Short, factual paragraphs retrieve
better than long narratives. Use the Teach K2-X form for a single fact you want answered word for word.
Thumbs up a good answer and K2-X stores a lesson linking that question to that passage, so a similar
question next time prefers it.`,
  },
  {
    title: 'How to add knowledge and teach K2-X',
    source: 'manual:guide',
    kind: 'note',
    trust: 1.2,
    content: `Open the Knowledge tab to add a document. Give it a title, a source label such as
"team-handbook" or "project-notes", and paste the text. The Add document button saves it and it becomes
searchable immediately. You can also choose a .txt, .md, .csv or .json file and K2-X reads it in the
browser and uploads the text.

Open the Learn tab to teach K2-X a fact. Type the question exactly as you would ask it, then the answer
you want, and press Teach K2-X. Taught answers are stored with high trust so they win against ordinary
documents. The Learn tab also manages query aliases: if you say "deploy" and your documents say
"release pipeline", add an alias so K2-X expands the query automatically.

Feedback works like this. Thumbs up on an answer adds a small permanent boost to the knowledge document
that produced it and records a lesson for that question. Thumbs down lowers the boost, so a weak passage
sinks in future results. The statistics panel shows documents, chunks, feedback and lessons.`,
  },
  {
    title: 'How to connect GitHub repositories',
    source: 'manual:github',
    kind: 'note',
    trust: 1.2,
    content: `Open the GitHub tab and enter a repository as owner/name, for example octocat/Hello-World.
Public repositories need no token and no API key: K2-X uses the public GitHub REST API to read the file
tree and raw.githubusercontent.com to download text files. It indexes source code, Markdown, JSON,
configuration and documentation, skipping folders such as node_modules, dist, build and .git.

K2-X imports up to 40 files by default, prioritizing the README and docs, then smaller source files. You
can raise the limit to 150 files per import. Imported files are stored with the source path
github:owner/repo/branch/file so you can re-import and replace them. After an import, ask questions like
"how does authentication work in my repo" and K2-X answers from the actual code with file citations.

For a private repository, create a GitHub personal access token with read-only contents permission and
paste it in the token field. The token is used for that request only and is never written to the
database. Unauthenticated GitHub requests are limited to 60 per hour, so wait a few minutes if you see a
rate limit error.`,
  },
  {
    title: 'How to deploy K2-X AI on Render',
    source: 'manual:deploy',
    kind: 'note',
    trust: 1.1,
    content: `K2-X AI is ready for Render. Push the project to a GitHub repository, then in Render choose
New and then Web Service, pick the repository, and Render reads the included render.yaml. The build
command is npm install and the start command is npm start. The server listens on the PORT variable that
Render provides and on host 0.0.0.0.

K2-X stores its knowledge in Neon PostgreSQL using the DATABASE_URL environment variable. Free Render web
services have an ephemeral filesystem, so the database resets on every deploy. To keep your knowledge
permanently, attach a Render disk: mount path /var/data, size 1 GB, and set DATABASE_PATH to
/var/data/k2-x.db. Render requires a paid instance type for persistent disks.

Set K2X_ACCESS_KEY to any long random string to lock the app: the browser asks for it once and stores
it locally, and every API call sends it. That keeps a public Render URL private to you. Set
K2X_AUTO_SEED to false if you do not want the built-in starter documents.

Backups: open /api/export to download a JSON file with all knowledge, aliases and feedback. Push the
project to GitHub and Render redeploys automatically on every commit.`,
  },
];

export async function seed({ silent = false } = {}) {
  let added = 0;
  for (const doc of DOCS) {
    const existing = await db.query('SELECT 1 FROM knowledge WHERE source = $1 LIMIT 1', [doc.source]);
    if (existing.rowCount) continue;
    await addKnowledge(doc);
    added += 1;
  }
  if (!silent) console.log(`Added ${added} missing starter documents.`);
  return added;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await initializeDatabase();
  await seed();
}
