const VERSION = "1.1.0";
let seedChecked = false;
const STOP = new Set("a an the and or but if then else of in on at to for with without from by as is are was were be been being do does did doing have has had having i me my we our you your he she it its they them their this that these those what which who whom when where why how can could should would will shall may might must not no yes so than too very just about into over under again also any some all each few more most other such only own same up down out off done get got make made like want need please tell know let us".split(/\s+/));

function stem(w) {
  let s = String(w || "").toLowerCase();
  if (s.length <= 3) return s;
  if (/ies$/.test(s) && s.length > 4) return s.slice(0, -3) + "y";
  if (/(sses|shes|ches|xes)$/.test(s)) return s.slice(0, -2);
  if (/(ing|edly)$/.test(s) && s.length > 5) s = s.replace(/(edly|ing)$/, "");
  else if (/ed$/.test(s) && s.length > 5) s = s.slice(0, -2);
  else if (/s$/.test(s) && !/ss$/.test(s) && s.length > 3) s = s.slice(0, -1);
  return s;
}
function tokenize(value) {
  return String(value || "").toLowerCase().replace(/```[\s\S]*?```/g, " codeblock ")
    .replace(/[^a-z0-9+#._\-\s]/g, " ").split(/\s+/)
    .filter(w => w && !/^[-_.]+$/.test(w) && !STOP.has(w)).map(stem).filter(Boolean);
}
function normalize(value) { return String(value || "").toLowerCase().replace(/\s+/g, " ").trim(); }
function sentences(value) {
  return String(value || "").replace(/\r/g, "").replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"'(\[])/).map(s => s.trim()).filter(s => s.length > 1);
}
function chunkText(value, size = 900, overlap = 150) {
  const clean = String(value || "").replace(/\r\n/g, "\n").trim();
  if (!clean) return [];
  const parts = [];
  let buffer = "";
  for (const paragraph of clean.split(/\n{2,}/)) {
    const p = paragraph.trim();
    if (!p) continue;
    if (p.length > size) {
      if (buffer) { parts.push(buffer); buffer = ""; }
      let piece = "";
      for (const sentence of sentences(p)) {
        if ((piece + " " + sentence).trim().length > size && piece) { parts.push(piece); piece = ""; }
        if (sentence.length > size) {
          if (piece) { parts.push(piece); piece = ""; }
          for (let i = 0; i < sentence.length; i += size) parts.push(sentence.slice(i, i + size));
        } else piece = piece ? piece + " " + sentence : sentence;
      }
      if (piece) parts.push(piece);
    } else if ((buffer + "\n\n" + p).length > size) {
      if (buffer) parts.push(buffer);
      buffer = p;
    } else buffer = buffer ? buffer + "\n\n" + p : p;
  }
  if (buffer) parts.push(buffer);
  return parts.map((part, i) => {
    if (!i || overlap <= 0) return part;
    const prior = sentences(parts[i - 1]);
    let tail = "";
    for (let j = prior.length - 1; j >= 0; j--) {
      const next = tail ? prior[j] + " " + tail : prior[j];
      if (next.length > overlap && tail) break;
      tail = next;
    }
    return (tail + "\n" + part).trim();
  }).filter(Boolean);
}
function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers } });
}
function error(message, status = 400) { return json({ error: message }, status); }
function now() { return Date.now(); }
async function all(db, sql, ...args) { return (await db.prepare(sql).bind(...args).all()).results || []; }
async function first(db, sql, ...args) { return db.prepare(sql).bind(...args).first(); }
async function run(db, sql, ...args) { return db.prepare(sql).bind(...args).run(); }

const STARTER = [
  ["What K2-X AI is", "manual:about", "note", 1.4, "K2-X AI is a private, self-hosted knowledge assistant. It answers questions from documents stored in its own database, shows the sources it used, and can learn from feedback and taught answers. The Cloudflare edition uses Workers for its API and D1 for persistent SQLite-compatible storage. It does not require an external language model or AI API key. Its answers are extractive: it selects and combines sentences from the knowledge base rather than inventing new facts."],
  ["How K2-X keeps answers accurate", "manual:accuracy", "note", 1.3, "K2-X searches its knowledge base using token matching, BM25-style relevance scoring, exact phrase matching, title and source matching, trust weights and learned feedback. It builds answers from sentences in retrieved passages and cites the documents used. If the retrieved passages do not cover enough of the question, K2-X refuses to guess and says the answer is not in its knowledge base. Add focused factual documents for better retrieval."],
  ["How to add knowledge and teach K2-X", "manual:guide", "note", 1.2, "Open the Knowledge tab to add a document with a title, source label and content. K2-X splits documents into overlapping chunks so passages can be searched. Open the Learn tab to teach K2-X a question and its exact answer. Taught answers receive a higher trust score. Query aliases expand your wording into related terms. Helpful and Wrong feedback adjusts source ranking and stores learning records."],
  ["How to connect GitHub repositories", "manual:github", "note", 1.2, "Open the GitHub tab and enter a repository as owner/name. Public repositories can be imported without a token. K2-X reads the repository tree and indexes supported text files such as README files, source code, Markdown, JSON and configuration. Private repositories require a GitHub token with read-only contents permission. The token is used only for that import request and is not stored."],
  ["How to deploy K2-X on Cloudflare for free", "manual:cloudflare", "note", 1.3, "K2-X can be deployed on the Cloudflare Workers Free plan. The web interface is served as static assets by the Worker. API requests run in the Worker runtime, and knowledge is stored in a Cloudflare D1 database. Create a D1 database named k2-x, put its database ID in wrangler.toml, apply migrations with npx wrangler d1 migrations apply k2-x --remote, set an access key with npx wrangler secret put K2X_ACCESS_KEY, and deploy with npx wrangler deploy. The free plan has usage limits and does not provide a conventional always-on Node.js server. D1 is persistent, unlike an ephemeral filesystem."],
];

async function addKnowledge(db, doc) {
  const content = String(doc.content || "").trim();
  if (!content) throw new Error("Content is required");
  const ts = now();
  const info = await run(db, "INSERT INTO knowledge (title,source,kind,content,trust,boost,hits,created_at,updated_at) VALUES (?,?,?,?,?,0,0,?,?)",
    String(doc.title || "Untitled").slice(0,300), String(doc.source || "manual").slice(0,500),
    String(doc.kind || "note").slice(0,40), content, Number.isFinite(doc.trust) ? doc.trust : 1, ts, ts);
  const id = info.meta.last_row_id;
  const chunks = chunkText(content);
  for (let start = 0; start < chunks.length; start += 75) {
    const statements = chunks.slice(start, start + 75).map((part, index) => {
      const tokens = tokenize(part);
      return db.prepare("INSERT INTO chunks (knowledge_id,ord,text,tokens,len) VALUES (?,?,?,?,?)")
        .bind(id, start + index, part, tokens.join(" "), tokens.length);
    });
    if (statements.length) await db.batch(statements);
  }
  return first(db, "SELECT * FROM knowledge WHERE id=?", id);
}
async function removeKnowledge(db, id) {
  const result = await run(db, "DELETE FROM knowledge WHERE id=?", id);
  return result.meta.changes > 0;
}
async function upsertBySource(db, doc) {
  const old = await first(db, "SELECT id FROM knowledge WHERE source=?", doc.source);
  if (old) await removeKnowledge(db, old.id);
  return addKnowledge(db, doc);
}
async function seed(db) {
  const count = await first(db, "SELECT COUNT(*) AS n FROM knowledge");
  if (count?.n) return;
  for (const [title, source, kind, trust, content] of STARTER) await addKnowledge(db, { title, source, kind, trust, content });
}
async function stats(db) {
  const k = await first(db, "SELECT COUNT(*) AS docs, COALESCE(SUM(length(content)),0) AS bytes FROM knowledge");
  const c = await first(db, "SELECT COUNT(*) AS chunks FROM chunks");
  const f = await first(db, "SELECT COUNT(*) AS total, SUM(CASE WHEN verdict='up' THEN 1 ELSE 0 END) AS up, SUM(CASE WHEN verdict='down' THEN 1 ELSE 0 END) AS down FROM feedback");
  const a = await first(db, "SELECT COUNT(*) AS aliases FROM aliases");
  const l = await first(db, "SELECT COUNT(*) AS lessons FROM lessons");
  const s = await first(db, "SELECT COUNT(*) AS n FROM (SELECT source FROM knowledge GROUP BY source)");
  return { docs:k.docs, chunks:c.chunks, bytes:k.bytes, feedback:{total:f.total||0,up:f.up||0,down:f.down||0}, aliases:a.aliases, lessons:l.lessons, sources:s.n, database:"Cloudflare D1" };
}
async function exportAll(db) {
  return { exportedAt:new Date().toISOString(),
    knowledge:await all(db,"SELECT title,source,kind,content,trust FROM knowledge ORDER BY id"),
    aliases:await all(db,"SELECT term,expansion FROM aliases ORDER BY id"),
    feedback:await all(db,"SELECT question,verdict,created_at FROM feedback ORDER BY id") };
}
async function searchKnowledge(db, question, context = "") {
  const primary = [...new Set(tokenize(question))];
  if (!primary.length) return [];
  const aliases = await all(db, "SELECT term,expansion FROM aliases");
  const expanded = new Set(primary);
  for (const a of aliases) {
    const term = tokenize(a.term);
    if (term.length && term.every(t => primary.includes(t))) tokenize(a.expansion).forEach(t => expanded.add(t));
  }
  const expansionOnly = [...expanded].filter(t => !primary.includes(t));
  const searchTerms = [...new Set([...primary, ...expansionOnly])].slice(0, 10);
  const predicates = searchTerms.map(() => "instr(' ' || c.tokens || ' ', ?) > 0");
  const params = searchTerms.map(t => " " + t + " ");
  const titlePredicates = searchTerms.map(() => "instr(lower(k.title || ' ' || k.source), ?) > 0");
  const titleParams = searchTerms;
  const where = [...predicates, ...titlePredicates].join(" OR ");
  const rows = await all(db, `SELECT c.id,c.knowledge_id,c.text,c.tokens,c.len,c.hits,k.title,k.source,k.kind,k.trust,k.boost
    FROM chunks c JOIN knowledge k ON k.id=c.knowledge_id
    WHERE ${where} ORDER BY c.id DESC LIMIT 600`, ...params, ...titleParams);
  if (!rows.length) return [];
  const lessons = await all(db, "SELECT tokens,chunk_id,weight FROM lessons ORDER BY id DESC LIMIT 100");
  const chunks = rows.map(r => {
    const toks = (r.tokens || "").split(" ").filter(Boolean);
    const tf = new Map();
    for (const t of toks) tf.set(t,(tf.get(t)||0)+1);
    return { ...r, tf, len:toks.length||1 };
  });
  const df = new Map();
  let totalLen = 0;
  for (const c of chunks) { for (const t of c.tf.keys()) df.set(t,(df.get(t)||0)+1); totalLen += c.len; }
  const N = chunks.length, avgdl = totalLen / N || 1, idf = t => Math.log(1+(N-(df.get(t)||0)+.5)/((df.get(t)||0)+.5));
  const contextTokens = [...new Set(tokenize(context))].filter(t => !primary.includes(t));
  const phrase = normalize(question), primarySet = new Set(primary);
  const scored = [];
  for (const c of chunks) {
    const titleText = normalize(c.title + " " + c.source);
    const tfScore = t => {
      const f = c.tf.get(t)||0;
      return f ? idf(t)*(f*2.4)/(f+1.4*(.25+.75*c.len/avgdl)) : 0;
    };
    let score = 0;
    for (const t of expanded) score += tfScore(t);
    for (const t of contextTokens) score += .3*tfScore(t);
    if (phrase.length > 8 && normalize(c.text).includes(phrase)) score += 3;
    let titleHits = 0, covered = 0, aliasCovered = 0;
    for (const t of primary) {
      if (titleText.includes(t)) titleHits++;
      if (c.tf.has(t) || titleText.includes(t)) covered++;
    }
    for (const t of expansionOnly) if (c.tf.has(t) || titleText.includes(t)) aliasCovered++;
    score += titleHits*.7 + Math.min(Math.max(c.trust ?? 1,0),3)*.35 + Math.max(Math.min(c.boost||0,4),-2) + Math.min(c.hits||0,10)*.05;
    for (const l of lessons) {
      if (l.chunk_id !== c.id) continue;
      const set = new Set(String(l.tokens||"").split(" ").filter(Boolean));
      let shared=0; for (const t of primarySet) if(set.has(t)) shared++;
      const union=primarySet.size+set.size-shared, overlap=union?shared/union:0;
      if(overlap>=.5) score += .9*overlap*Number(l.weight);
    }
    const coverage = Math.max(covered/primary.length, expansionOnly.length ? aliasCovered/expansionOnly.length*.8 : 0);
    if (coverage===0 && score<1.5) continue;
    scored.push({ chunkId:c.id, knowledgeId:c.knowledge_id, title:c.title, source:c.source, kind:c.kind, text:c.text, trust:c.trust, boost:c.boost, rawScore:score, coverage });
  }
  scored.sort((a,b)=>b.rawScore-a.rawScore);
  const top = scored[0]?.rawScore || 1;
  return scored.slice(0,8).map(r=>({...r,score:Math.max(0,Math.min(1,r.rawScore/top)),confidence:Math.max(0,Math.min(1,r.coverage*.65+(r.rawScore/top)*.35))}));
}
function composeAnswer(question, results) {
  if (!results.length || results[0].coverage < .34) return {
    answer:"I couldn't find enough reliable information about that in my knowledge base yet. You can teach me the answer in the Learn tab or add a relevant document.",
    confidence:0, grounded:false, sources:[]
  };
  const best = results[0];
  const q = new Set(tokenize(question));
  const candidates = [];
  for (const r of results.slice(0,4)) {
    for (const sentence of sentences(r.text)) {
      const tokens = new Set(tokenize(sentence));
      let overlap=0; for(const t of q) if(tokens.has(t)) overlap++;
      if (!overlap) continue;
      const score = overlap/Math.max(q.size,1) + r.score*.35 + (sentence.length<260?.08:0);
      candidates.push({sentence,score,r});
    }
  }
  candidates.sort((a,b)=>b.score-a.score);
  const chosen=[]; const seen=new Set();
  for(const c of candidates) {
    const key=normalize(c.sentence);
    if(seen.has(key)) continue;
    seen.add(key); chosen.push(c);
    if(chosen.length>=4) break;
  }
  const answer = chosen.length ? chosen.map(c=>c.sentence).join(" ") : best.text.slice(0,700);
  return {
    answer, confidence:Math.round(best.confidence*100), grounded:true,
    sources:results.slice(0,3).map((r,i)=>({n:i+1,chunkId:r.chunkId,title:r.title,source:r.source,relevance:Math.round(r.score*100)}))
  };
}
function parseRepo(input) {
  const raw=String(input||"").trim().replace(/^git@github\.com:/,"").replace(/^https?:\/\/(www\.)?github\.com\//i,"").replace(/\.git$/,"").replace(/\/+$/,"");
  const [owner,repo]=raw.split("/");
  if(!owner||!repo) throw new Error("Use owner/repository or a GitHub repository URL.");
  return {owner,repo};
}
const SKIP=/(^|\/)(node_modules|\.git|dist|build|out|vendor|\.next|coverage|__pycache__|\.venv|venv|target|package-lock\.json|yarn\.lock|pnpm-lock\.yaml)(\/|$)/i;
const EXT=new Set("js mjs cjs ts tsx jsx json md mdx txt py rb go rs java kt c h cpp hpp cs php sh bash zsh yml yaml toml ini cfg sql html css scss sass less vue svelte astro graphql gql swift dart lua r".split(" "));
function isText(path) {
  if(SKIP.test(path)) return false;
  const base=path.split("/").pop().toLowerCase();
  if(base.startsWith(".env")||base.endsWith(".min.js")||base.endsWith(".map")) return false;
  if(/^(readme|license|licence|changelog|authors|contributors|notice|copying|dockerfile|makefile|procfile)$/i.test(base)) return true;
  return EXT.has(base.includes(".")?base.split(".").pop():"");
}
async function importGithub(db, body, env) {
  const {owner,repo}=parseRepo(body.repo), token=String(body.token||env.GITHUB_TOKEN||"").trim();
  const headers={Accept:"application/vnd.github+json","User-Agent":"k2-x","X-GitHub-Api-Version":"2022-11-28"};
  if(token) headers.Authorization="Bearer "+token;
  async function gh(url) {
    const res=await fetch(url,{headers});
    if(!res.ok) { const detail=(await res.text()).slice(0,250); throw new Error(res.status===404?"Repository not found or private.":res.status===403?"GitHub rate limit reached. Try later or provide a token.":`GitHub API error ${res.status}: ${detail}`); }
    return res.json();
  }
  const meta=await gh(`https://api.github.com/repos/${owner}/${repo}`);
  const branch=String(body.branch||meta.default_branch||"main");
  const tree=await gh(`https://api.github.com/repos/${owner}/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`);
  if(!Array.isArray(tree.tree)) throw new Error("Could not read repository file tree");
  const max=Math.max(1,Math.min(Number(body.maxFiles)||40,100));
  let files=tree.tree.filter(x=>x.type==="blob"&&isText(x.path)&&(x.size||0)<=150000);
  files.sort((a,b)=>(/readme/i.test(a.path)?0:/\.(md|mdx|txt)$/i.test(a.path)?1:2)-(/readme/i.test(b.path)?0:/\.(md|mdx|txt)$/i.test(b.path)?1:2)||(a.size||0)-(b.size||0));
  const truncated=files.length>max||tree.truncated===true; files=files.slice(0,max);
  let imported=0;
  for(const file of files) {
    const url=`https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(branch)}/${file.path.split("/").map(encodeURIComponent).join("/")}`;
    const res=await fetch(url,{headers:{"User-Agent":"k2-x"}});
    if(!res.ok) continue;
    const content=await res.text();
    if(!content.trim()||content.length>300000) continue;
    await upsertBySource(db,{title:`${repo}/${file.path}`,source:`github:${owner}/${repo}/${branch}/${file.path}`,kind:"code",trust:1.1,content:`Repository: ${owner}/${repo}\nFile: ${file.path}\nBranch: ${branch}\n\n${content}`});
    imported++;
  }
  return {repo:`${owner}/${repo}`,branch,imported,truncated,note:imported?`Indexed ${imported} files. Ask K2-X about that repository now.`:"No readable text files were found."};
}

async function api(request, env, url) {
  const db=env.DB, path=url.pathname, method=request.method;
  if(path==="/api/health"&&method==="GET") return json({ok:true,name:"K2-X AI",version:VERSION,locked:Boolean(env.K2X_ACCESS_KEY),database:"Cloudflare D1",time:new Date().toISOString()});
  if(env.K2X_ACCESS_KEY) {
    const supplied=request.headers.get("x-k2-x-key")||url.searchParams.get("key");
    if(supplied!==env.K2X_ACCESS_KEY) return error("Locked. Enter the K2-X access key.",401);
  }
  if(path==="/api/stats"&&method==="GET") return json(await stats(db));
  if(path==="/api/export"&&method==="GET") return json(await exportAll(db),200,{"content-disposition":`attachment; filename="k2-x-backup-${new Date().toISOString().slice(0,10)}.json"`});
  if(path==="/api/knowledge"&&method==="GET") {
    const q=String(url.searchParams.get("q")||"").trim(), limit=Math.max(1,Math.min(Number(url.searchParams.get("limit"))||50,200)), offset=Math.max(0,Number(url.searchParams.get("offset"))||0);
    const items=q ? await all(db,`SELECT k.id,k.title,k.source,k.kind,k.trust,k.boost,k.hits,k.created_at,k.updated_at,length(k.content) AS size,(SELECT COUNT(*) FROM chunks c WHERE c.knowledge_id=k.id) AS chunk_count FROM knowledge k WHERE k.title LIKE ? OR k.source LIKE ? OR k.content LIKE ? ORDER BY k.updated_at DESC LIMIT ? OFFSET ?`,`%${q}%`,`%${q}%`,`%${q}%`,limit,offset)
      : await all(db,`SELECT k.id,k.title,k.source,k.kind,k.trust,k.boost,k.hits,k.created_at,k.updated_at,length(k.content) AS size,(SELECT COUNT(*) FROM chunks c WHERE c.knowledge_id=k.id) AS chunk_count FROM knowledge k ORDER BY k.updated_at DESC LIMIT ? OFFSET ?`,limit,offset);
    const src=await all(db,"SELECT source,COUNT(*) AS docs,SUM(length(content)) AS bytes,MAX(updated_at) AS updated_at FROM knowledge GROUP BY source ORDER BY updated_at DESC");
    return json({items,sources:src,total:(await stats(db)).docs});
  }
  if(path==="/api/knowledge"&&method==="POST") {
    try {
      const body=await request.json(), docs=Array.isArray(body.documents)?body.documents:[body], created=[];
      for(const doc of docs) if(doc&&String(doc.content||"").trim()) {
        const payload={title:doc.title||"Untitled note",source:doc.source||`manual:${now()}`,kind:doc.kind||"note",content:doc.content,trust:Number(doc.trust)||1};
        const row=doc.replace?await upsertBySource(db,payload):await addKnowledge(db,payload);
        created.push({id:row.id,title:row.title});
      }
      return created.length?json({created:created.length,items:created},201):error("Nothing to save: content is required.");
    } catch(e) { return error(e.message,500); }
  }
  const itemMatch=path.match(/^\/api\/knowledge\/(\d+)$/);
  if(itemMatch) {
    const id=Number(itemMatch[1]);
    if(method==="GET") { const row=await first(db,"SELECT k.*,(SELECT COUNT(*) FROM chunks c WHERE c.knowledge_id=k.id) AS chunk_count FROM knowledge k WHERE k.id=?",id); return row?json(row):error("Not found",404); }
    if(method==="DELETE") return await removeKnowledge(db,id)?json({deleted:true}):error("Not found",404);
    if(method==="PATCH") {
      const row=await first(db,"SELECT * FROM knowledge WHERE id=?",id); if(!row) return error("Not found",404);
      const body=await request.json(), title=body.title??row.title, content=body.content??row.content, trust=Number.isFinite(body.trust)?body.trust:row.trust;
      await run(db,"UPDATE knowledge SET title=?,content=?,trust=?,updated_at=? WHERE id=?",title,content,trust,now(),id);
      if(body.content!=null) {
        await run(db,"DELETE FROM chunks WHERE knowledge_id=?",id);
        const parts=chunkText(content);
        if(parts.length) await db.batch(parts.map((part,ord)=>{const t=tokenize(part);return db.prepare("INSERT INTO chunks(knowledge_id,ord,text,tokens,len) VALUES(?,?,?,?,?)").bind(id,ord,part,t.join(" "),t.length);}));
      }
      return json(await first(db,"SELECT * FROM knowledge WHERE id=?",id));
    }
  }
  if(path==="/api/ask"&&method==="POST") {
    try {
      const body=await request.json(), question=String(body.question||"").trim();
      if(!question) return error("Ask a question first.");
      if(question.length>4000) return error("Question is too long (4000 chars max).");
      const history=body.history!==false?await first(db,"SELECT content FROM messages WHERE role='user' ORDER BY id DESC LIMIT 1"):null;
      const results=await searchKnowledge(db,question,history?.content||"");
      const result=composeAnswer(question,results);
      await run(db,"INSERT INTO messages(role,content,created_at) VALUES('user',?,?)",question,now());
      await run(db,"INSERT INTO messages(role,content,created_at) VALUES('assistant',?,?)",result.answer,now());
      return json({...result,question,learnedSources:result.sources.length,at:new Date().toISOString()});
    } catch(e) { return error(e.message,500); }
  }
  if(path==="/api/teach"&&method==="POST") {
    try {
      const body=await request.json(), question=String(body.question||"").trim(), answer=String(body.answer||"").trim();
      if(!question||!answer) return error("Both question and answer are required.");
      const doc=await addKnowledge(db,{title:`Taught: ${question.slice(0,140)}`,source:"taught",kind:"qa",content:`Question: ${question}\n\nAnswer: ${answer}`,trust:2.5});
      if(body.alias) await addAlias(db,{term:question,expansion:answer});
      return json({id:doc.id,title:doc.title,taught:true},201);
    } catch(e) { return error(e.message); }
  }
  if(path==="/api/feedback"&&method==="POST") {
    try {
      const body=await request.json(), question=String(body.question||"").trim(), chunkId=Number(body.chunkId)||null, verdict=body.verdict==="up"?"up":"down";
      if(!question) return error("Question is required.");
      await run(db,"INSERT INTO feedback(question,chunk_id,verdict,created_at) VALUES(?,?,?,?)",question,chunkId,verdict,now());
      if(chunkId) {
        const delta=verdict==="up"?.25:-.3;
        await run(db,"UPDATE knowledge SET boost=MAX(-2,MIN(4,boost+?)),hits=MAX(0,hits+?),updated_at=? WHERE id=(SELECT knowledge_id FROM chunks WHERE id=?)",delta,verdict==="up"?1:0,now(),chunkId);
        if(verdict==="up") await run(db,"UPDATE chunks SET hits=hits+1 WHERE id=?",chunkId);
        await run(db,"INSERT INTO lessons(question,tokens,chunk_id,weight,created_at) VALUES(?,?,?,?,?)",question,tokenize(question).join(" "),chunkId,verdict==="up"?1:-.8,now());
      }
      return json({ok:true,verdict,stats:(await stats(db)).feedback});
    } catch(e) { return error(e.message,500); }
  }
  if(path==="/api/aliases"&&method==="GET") return json({items:await all(db,"SELECT id,term,expansion FROM aliases ORDER BY id DESC")});
  if(path==="/api/aliases"&&method==="POST") {
    try { const body=await request.json(); return json(await addAlias(db,body),201); } catch(e) { return error(e.message); }
  }
  const aliasMatch=path.match(/^\/api\/aliases\/(\d+)$/);
  if(aliasMatch&&method==="DELETE") { const r=await run(db,"DELETE FROM aliases WHERE id=?",Number(aliasMatch[1])); return r.meta.changes?json({deleted:true}):error("Not found",404); }
  if(path==="/api/github/import"&&method==="POST") {
    try { const body=await request.json(); return json(await importGithub(db,body,env)); } catch(e) { return error(e.message); }
  }
  if(path==="/api/github/repos"&&method==="GET") {
    const rows=await all(db,"SELECT source,COUNT(*) AS docs,MAX(updated_at) AS updated_at FROM knowledge WHERE source LIKE 'github:%' GROUP BY source ORDER BY updated_at DESC");
    const repos=new Map();
    for(const row of rows) {
      const p=row.source.split("/"), key=p.slice(0,3).join("/");
      const entry=repos.get(key)||{repo:p.slice(0,3).join("/").replace("github:",""),files:0,updated_at:0};
      entry.files+=row.docs; entry.updated_at=Math.max(entry.updated_at,row.updated_at); repos.set(key,entry);
    }
    return json({items:[...repos.values()]});
  }
  if(path==="/api/messages/clear"&&method==="POST") { await run(db,"DELETE FROM messages"); return json({ok:true}); }
  return error("Unknown API route",404);
}
async function addAlias(db, {term,expansion}) {
  const clean=String(term||"").trim(), expand=String(expansion||"").trim();
  if(!clean||!expand) throw new Error("Both term and expansion are required");
  const old=await first(db,"SELECT id FROM aliases WHERE lower(term)=lower(?)",clean);
  if(old) await run(db,"UPDATE aliases SET expansion=? WHERE id=?",expand,old.id);
  else await run(db,"INSERT INTO aliases(term,expansion,created_at) VALUES(?,?,?)",clean,expand,now());
  return {term:clean,expansion:expand};
}

export default {
  async fetch(request, env) {
    const url=new URL(request.url);
    try {
      if(url.pathname.startsWith("/api/")) {
        if(!seedChecked && env.K2X_AUTO_SEED!=="false") {
          await seed(env.DB);
          seedChecked = true;
        }
        return await api(request,env,url);
      }
      return env.ASSETS.fetch(request);
    } catch(e) {
      return json({error:e?.message||"Internal server error"},500);
    }
  }
};
