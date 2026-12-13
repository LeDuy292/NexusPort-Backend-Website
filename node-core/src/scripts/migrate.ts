import 'dotenv/config';
import { readdir, readFile } from 'fs/promises';
import { resolve } from 'path';
import pool from '../infrastructure/database/db';
import { connectWithCapacityRetry } from '../infrastructure/database/connection-capacity';
const { pendingMigrations, applyMigration } = require('../../../database/scripts/migration-state.cjs');

export async function main() {
  let lastNotice = 0;
  const client = await connectWithCapacityRetry(() => pool.connect(), {
    timeoutMs: 30000,
    onRetry: () => {
      if (Date.now() - lastNotice >= 5000) {
        console.warn('[DB] PostgreSQL connection limit reached. Waiting for a free slot (up to 30s); schema verification is still required.');
        lastNotice = Date.now();
      }
    },
  });
  try {
    await client.query("SELECT pg_advisory_lock(hashtext('nexusport-schema-migrations'))");
    const applied = new Set((await client.query('SELECT version FROM nexusport_schema_versions')).rows.map(r => r.version));
    const folder = resolve(__dirname, '../../../database/migrations');
    const pending: string[] = pendingMigrations(await readdir(folder), applied);
    if (pending.length && process.argv.includes('--require-current')) throw new Error(`Database needs migrations: ${pending.join(', ')}. Run npm run db:migrate before starting Node Core.`);
    if (!pending.length) console.log('Schema is up to date.');
    for (const file of pending) {
      console.log(`Pending: ${file}`);
      if (!process.argv.includes('--apply')) continue;
      const sql = await readFile(resolve(folder, file), 'utf8');
      await applyMigration(client, file, sql);
      console.log(`Applied and verified: ${file}`);
    }
  } finally {
    await client.query('ROLLBACK').catch(() => {});
    await client.query("SELECT pg_advisory_unlock(hashtext('nexusport-schema-migrations'))").catch(() => {});
    client.release();
  }
}
if (require.main === module) main().catch(error => {
  console.error(error.code === '53300'
    ? '[DB] No PostgreSQL slot became available after 30s. Node Core was not started. Close unused DB clients or increase the database connection capacity, then retry npm run dev.'
    : error.message);
  process.exitCode = 1;
}).finally(() => pool.end());
