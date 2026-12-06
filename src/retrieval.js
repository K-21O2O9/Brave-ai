import { jaccard, normalizeForMatch, tokenize } from './text.js';

let stamp=0, cache=null;

// Lightweight intent vocabulary: connect common wording without requiring an external model.
const SYNONYMS = {
  creat: ['make', 'draft', 'generat', 'writ'],
  document: ['doc', 'file', 'report', 'text'],
  learn: ['teach', 'train', 'remember'],
  teach: ['learn', 'train'],
  fix: ['repair', 'debug', 'solve'],
  bug: ['error', 'issue', 'defect'],
  website: ['web', 'site', 'app'],
  code: ['source', 'program', 'script'],
  explain: ['describe', 'clarify', 'detail'],
  fast: ['quick', 'speed', 'performance'],
  mobile: ['phone', 'android', 'responsive'],
};
export function invalidateIndex(){stamp+=1;}

async function buildIndex(database){
  const {rows}=await database.query(
    `SELECT c.id,c.knowledge_id,c.ord,c.text,c.tokens,c.len,c.hits,
      k.title,k.source,k.kind,k.trust,k.boost
     FROM chunks c JOIN knowledge k ON k.id=c.knowledge_id`);
  const df=new Map(); let totalLen=0;
  const chunks=rows.map(row=>{
    const toks=row.tokens?row.tokens.split(' ').filter(Boolean):tokenize(row.text);
    const tf=new Map(); for(const t of toks)tf.set(t,(tf.get(t)||0)+1);
    for(const t of tf.keys())df.set(t,(df.get(t)||0)+1);
    totalLen+=toks.length; return {...row,tf,len:toks.length||1};
  });
  return {chunks,df,N:chunks.length,avgdl:chunks.length?totalLen/chunks.length:1};
}
async function getIndex(database){
  if(!cache||cache.stamp!==stamp)cache={stamp,...await buildIndex(database)};
  return cache;
}
export async function search(database,question,{limit=8,context=''}={}){
  const index=await getIndex(database),{chunks,df,N,avgdl}=index;
  const qPrimary=[...new Set(tokenize(question))];
  if(!qPrimary.length||!chunks.length)return [];
  const qContext=[...new Set(tokenize(context))].filter(t=>!qPrimary.includes(t));
  const [aliasesResult,lessonsResult]=await Promise.all([
    database.query('SELECT term,expansion FROM aliases'),
    database.query('SELECT tokens,chunk_id,weight FROM lessons ORDER BY id DESC LIMIT 400')
  ]);
  const expanded=new Set(qPrimary);
  for(const term of qPrimary){
    for(const synonym of SYNONYMS[term] || []) expanded.add(synonym);
  }
  for(const alias of aliasesResult.rows){
    const termTokens=tokenize(alias.term);
    if(termTokens.length&&termTokens.every(t=>qPrimary.includes(t)))for(const t of tokenize(alias.expansion))expanded.add(t);
  }
  const qAll=[...expanded], expansionOnly=qAll.filter(t=>!qPrimary.includes(t));
  const idf=term=>Math.log(1+(N-(df.get(term)||0)+0.5)/((df.get(term)||0)+0.5));
  const lessons=lessonsResult.rows.map(l=>({...l,tokens:new Set(l.tokens.split(' ').filter(Boolean))}));
  const primarySet=new Set(qPrimary),phrase=normalizeForMatch(question),k1=1.4,b=0.75,scored=[];
  for(const chunk of chunks){
    const saturate=term=>{const f=chunk.tf.get(term)||0;if(!f)return 0;return(idf(term)*(f*(k1+1)))/(f+k1*(1-b+(b*chunk.len)/avgdl));};
    let score=0;for(const term of qAll)score+=saturate(term);for(const term of qContext)score+=0.3*saturate(term);
    if(phrase.length>8&&normalizeForMatch(chunk.text).includes(phrase))score+=3;
    const titleText=normalizeForMatch(`${chunk.title||''} ${chunk.source||''}`);
    let titleHits=0;for(const term of qPrimary)if(titleText.includes(term))titleHits++;
    score+=titleHits*0.7;score+=Math.min(Math.max(chunk.trust??1,0),3)*0.35;
    score+=Math.max(Math.min(chunk.boost||0,4),-2);score+=Math.min(chunk.hits||0,10)*0.05;
    for(const lesson of lessons){if(Number(lesson.chunk_id)!==Number(chunk.id))continue;const overlap=jaccard(primarySet,lesson.tokens);if(overlap>=0.5)score+=0.9*overlap*lesson.weight;}
    let covered=0;for(const term of qPrimary)if(chunk.tf.has(term)||titleText.includes(term))covered++;
    const primaryCoverage=qPrimary.length?covered/qPrimary.length:0;
    let aliasCovered=0;for(const term of expansionOnly)if(chunk.tf.has(term)||titleText.includes(term))aliasCovered++;
    const aliasCoverage=expansionOnly.length?(aliasCovered/expansionOnly.length)*0.8:0;
    const coverage=Math.max(primaryCoverage,aliasCoverage);
    if(coverage===0&&score<1.5)continue;
    scored.push({chunkId:Number(chunk.id),knowledgeId:Number(chunk.knowledge_id),title:chunk.title,source:chunk.source,kind:chunk.kind,text:chunk.text,trust:chunk.trust,boost:chunk.boost,rawScore:score,coverage,matchedTerms:qPrimary.filter(t=>chunk.tf.has(t))});
  }
  if(!scored.length)return [];
  scored.sort((a,b2)=>b2.rawScore-a.rawScore);const top=scored[0].rawScore||1;
  return scored.slice(0,limit).map(r=>({...r,score:Math.max(0,Math.min(1,r.rawScore/top)),confidence:Math.max(0,Math.min(1,r.coverage*0.65+(r.rawScore/top)*0.35))}));
}
