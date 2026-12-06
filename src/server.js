import fs from 'node:fs';
import path from 'node:path';

// Minimal .env loader (no extra dependency). Real environment variables always win.
const envFile = path.join(process.cwd(), '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!match) continue;
    const [, key, rawValue] = match;
    if (process.env[key] !== undefined) continue;
    process.env[key] = rawValue.replace(/^["']|["']$/g, '');
  }
}

const { db } = await import('./db.js');
const { createApp } = await import('./app.js');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';

const app = createApp();
app.locals.db = db;

app.listen(PORT, HOST, () => {
  console.log(`Brave AI listening on http://${HOST}:${PORT}`);
  console.log(`Database: ${process.env.DATABASE_PATH || 'data/brave.db'}`);
  console.log(`Access lock: ${process.env.BRAVE_ACCESS_KEY ? 'ON' : 'OFF'}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    try {
      db.close();
    } catch {
      /* ignore */
    }
    process.exit(0);
  });
}
