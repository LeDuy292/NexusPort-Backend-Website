'use strict';

/**
 * NexusPort Single-Command Database Bootstrapper
 * Chạy: npm run db:init
 *
 * 1. Đọc DATABASE_URL (hoặc DB_HOST/DB_PORT/DB_NAME/DB_USER/DB_PASSWORD) từ .env
 * 2. Nếu DB đích chưa có bảng `users`: nạp toàn bộ cấu trúc từ `database/bootstrap.sql`
 * 3. Áp dụng tự động mọi file migration mới hơn trong `database/migrations/`
 * 4. Xác minh lại bằng `database/scripts/verify-schema.cjs`
 *
 * Tùy chọn:
 *   --force-reset   Xóa sạch schema public trước khi nạp (CHỈ dùng cho DB mới/dev!)
 *   --with-seed     Chạy thêm `src/scripts/seed.js` sau khi khởi tạo schema
 */

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { Client } = require('pg');
const { bootstrapSql, pendingMigrations, applyMigration } = require('./migration-state.cjs');
const { verifySchema, readSnapshot } = require('./verify-schema.cjs');

const BE_ROOT = path.resolve(__dirname, '..', '..');
const BOOTSTRAP_SQL = path.join(BE_ROOT, 'database', 'bootstrap.sql');
const MIGRATIONS_DIR = path.join(BE_ROOT, 'database', 'migrations');
const VERIFY_SCRIPT = path.join(BE_ROOT, 'database', 'scripts', 'verify-schema.cjs');

function resolveDatabaseUrl() {
  if (process.env.TARGET_DATABASE_URL) return process.env.TARGET_DATABASE_URL.trim();
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL.trim();
  const host = process.env.DB_HOST || 'localhost';
  const port = process.env.DB_PORT || '5432';
  const name = process.env.DB_NAME || 'nexusport';
  const user = process.env.DB_USER || 'postgres';
  const pass = process.env.DB_PASSWORD || '';
  return `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(pass)}@${host}:${port}/${name}`;
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const forceReset = args.has('--force-reset');
  const withSeed = args.has('--with-seed');

  const dbUrl = resolveDatabaseUrl();
  const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(new URL(dbUrl).hostname);

  if (forceReset && !isLocal && !args.has('--allow-remote-reset')) {
    throw new Error('Từ chối --force-reset trên DB remote. Nếu chắc chắn muốn xóa sạch, thêm cờ --allow-remote-reset.');
  }

  const client = new Client({
    connectionString: dbUrl.replace(/\?.*/, ''),
    ssl: isLocal ? false : { rejectUnauthorized: false },
  });
  await client.connect();

  try {
    await client.query("SELECT pg_advisory_lock(hashtext('nexusport-schema-migrations'))");
    if (forceReset) {
      console.log('[db:init] Đang làm mới schema public (--force-reset)...');
      await client.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    }

    const hasUsers = (await client.query(`SELECT to_regclass('public.users') IS NOT NULL AS ready`)).rows[0].ready;
    if (!hasUsers) {
      if (!fs.existsSync(BOOTSTRAP_SQL)) {
        throw new Error(`Không tìm thấy file ${BOOTSTRAP_SQL}`);
      }
      console.log('[db:init] DB trống -> đang nạp cấu trúc chuẩn từ database/bootstrap.sql...');
      const sql = bootstrapSql(fs.readFileSync(BOOTSTRAP_SQL, 'utf8'));
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('SET search_path TO public');
        const snapshot = readSnapshot();
        const problems = await verifySchema(client, snapshot, { checkMigrations: false });
        if (problems.length) throw new Error(`Bootstrap khác schema snapshot: ${problems.join('; ')}`);
        // The schema-only dump is already at this snapshot. Historical data
        // migrations must not be replayed against its final tables/views.
        for (const version of snapshot.migrations) {
          await client.query('INSERT INTO nexusport_schema_versions(version,description) VALUES($1,$2) ON CONFLICT(version) DO NOTHING',
            [version, `Verified bootstrap baseline from schema snapshot ${snapshot.exportedAt}`]);
        }
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
      console.log('[db:init] Đã nạp bootstrap.sql thành công.');
    } else {
      console.log('[db:init] DB đã có cấu trúc cơ bản -> bỏ qua bootstrap.sql, kiểm tra migration mới...');
    }

    // Áp dụng các file migration chưa ghi nhận
    const applied = new Set((await client.query('SELECT version FROM nexusport_schema_versions')).rows.map(r => r.version));

    const files = pendingMigrations(fs.readdirSync(MIGRATIONS_DIR), applied);
    let appliedCount = 0;
    for (const file of files) {
      const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
      try {
        await applyMigration(client, file, sql);
        appliedCount += 1;
        console.log(`  [OK] Migration ${file}`);
      } catch (err) {
        try { await client.query('ROLLBACK'); } catch {}
        throw new Error(`Migration ${file} thất bại: ${err.message}`, { cause: err });
      }
    }
    console.log(`[db:init] Hoàn tất migration mới: ${appliedCount} file.`);
  } finally {
    await client.query('ROLLBACK').catch(() => {});
    await client.query("SELECT pg_advisory_unlock(hashtext('nexusport-schema-migrations'))").catch(() => {});
    await client.end();
  }

  console.log('[db:init] Đang xác minh schema với verify-schema.cjs...');
  execFileSync(process.execPath, [VERIFY_SCRIPT], {
    stdio: 'inherit',
    env: { ...process.env, TARGET_DATABASE_URL: dbUrl },
  });

  if (withSeed) {
    console.log('[db:init] Đang chạy seed tài khoản cơ bản...');
    execFileSync(process.execPath, [path.join(BE_ROOT, 'src', 'scripts', 'seed.js')], {
      stdio: 'inherit',
      env: { ...process.env, DATABASE_URL: dbUrl },
    });
  }

  console.log('[db:init] Cơ sở dữ liệu NexusPort đã sẵn sàng!');
}

main().catch((err) => {
  console.error('[db:init] Lỗi:', err.message);
  process.exit(1);
});
