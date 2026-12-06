import fs from 'node:fs';
import path from 'node:path';

// Load local .env without overriding Render-provided environment variables.
const envFile=path.join(process.cwd(),'.env');
if(fs.existsSync(envFile)){
  for(const line of fs.readFileSync(envFile,'utf8').split(/\r?\n/)){
    const match=line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/);
    if(!match)continue;
    const [,key,raw]=match;
    if(process.env[key]===undefined)process.env[key]=raw.replace(/^["']|["']$/g,'');
  }
}

const {db,initializeDatabase}=await import('./db.js');
const {createApp}=await import('./app.js');
const PORT=Number(process.env.PORT)||3000;
const HOST=process.env.HOST||'0.0.0.0';

try{
  await initializeDatabase();
  const app=await createApp();
  app.locals.db=db;
  const server=app.listen(PORT,HOST,()=>{
    console.log(`K2-X AI listening on http://${HOST}:${PORT}`);
    console.log('Database: Neon PostgreSQL');
    console.log(`Access lock: ${process.env.K2X_ACCESS_KEY?'ON':'OFF'}`);
  });
  const shutdown=()=>server.close(async()=>{await db.end();process.exit(0);});
  process.on('SIGINT',shutdown);
  process.on('SIGTERM',shutdown);
}catch(error){
  console.error('K2-X startup failed:',error);
  await db.end().catch(()=>{});
  process.exit(1);
}
