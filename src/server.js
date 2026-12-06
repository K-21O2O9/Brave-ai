import { db, initializeDatabase } from './db.js';
import { createApp } from './app.js';

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';

try {
  await initializeDatabase();
  const app = await createApp();
  app.locals.db = db;
  const server = app.listen(PORT, HOST, () => {
    console.log(`K2-X AI listening on http://${HOST}:${PORT}`);
    console.log('Database: Neon PostgreSQL');
    console.log(`Access lock: ${process.env.K2X_ACCESS_KEY ? 'ON' : 'OFF'}`);
  });
  const shutdown = () => server.close(async () => { await db.end(); process.exit(0); });
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
} catch (error) {
  console.error('K2-X startup failed:', error);
  await db.end().catch(() => {});
  process.exit(1);
}
