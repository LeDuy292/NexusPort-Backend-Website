'use strict';

/**
 * Tự động sao lưu PostgreSQL (pg_dump + gzip) lên AWS S3.
 * Chạy: npm run db:backup
 *
 * Biến môi trường cần có (.env hoặc GitHub Actions Secrets):
 *   DATABASE_URL
 *   AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_REGION, AWS_BUCKET_NAME
 *   BACKUP_S3_PREFIX (tùy chọn, mặc định: backups/db)
 */

require('dotenv').config();
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { spawn } = require('child_process');
const { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');

function findPgDump() {
  if (process.env.PG_DUMP_PATH) return process.env.PG_DUMP_PATH;
  const winCandidates = [
    'C:\\Program Files\\PostgreSQL\\18\\bin\\pg_dump.exe',
    'C:\\Program Files\\PostgreSQL\\17\\bin\\pg_dump.exe',
    'C:\\Program Files\\PostgreSQL\\16\\bin\\pg_dump.exe',
  ];
  for (const p of winCandidates) {
    if (fs.existsSync(p)) return p;
  }
  return 'pg_dump';
}

function runPgDumpGzip(dbUrl, outGzPath) {
  return new Promise((resolve, reject) => {
    const pgDumpBin = findPgDump();
    const child = spawn(pgDumpBin, [dbUrl, '--no-owner', '--no-privileges'], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const gzip = zlib.createGzip({ level: 9 });
    const outStream = fs.createWriteStream(outGzPath);
    let stderr = '';

    child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
    child.on('error', reject);
    outStream.on('error', reject);

    child.stdout.pipe(gzip).pipe(outStream);

    let exitCode = null;
    child.on('close', (code) => {
      exitCode = code;
      if (code !== 0) reject(new Error(`pg_dump thoát với mã ${code}: ${stderr.trim()}`));
    });
    outStream.on('finish', () => {
      if (exitCode === null || exitCode === 0) resolve();
    });
  });
}

async function main() {
  const dbUrl = (process.env.BACKUP_DATABASE_URL || process.env.DATABASE_URL || '').trim();
  if (!dbUrl) throw new Error('Thiếu biến DATABASE_URL.');

  const bucket = process.env.AWS_BUCKET_NAME || process.env.AWS__BucketName;
  const region = process.env.AWS_REGION || process.env.AWS__Region || 'us-east-1';
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID || process.env.AWS__AccessKey;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY || process.env.AWS__SecretKey;
  if (!bucket || !accessKeyId || !secretAccessKey) {
    throw new Error('Thiếu cấu hình AWS S3 (AWS_BUCKET_NAME, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY).');
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const fileName = `nexusport-db-${stamp}Z.sql.gz`;
  const tmpFile = path.join(os.tmpdir(), fileName);
  const prefix = (process.env.BACKUP_S3_PREFIX || 'backups/db').replace(/^\/+|\/+$/g, '');
  const s3Key = `${prefix}/${fileName}`;

  console.log(`[db:backup] Đang xuất & nén PostgreSQL -> ${tmpFile}...`);
  await runPgDumpGzip(dbUrl, tmpFile);
  const stat = fs.statSync(tmpFile);
  console.log(`[db:backup] Đã nén xong: ${(stat.size / 1024).toFixed(1)} KB`);

  const s3 = new S3Client({
    region,
    credentials: { accessKeyId, secretAccessKey },
  });

  console.log(`[db:backup] Đang tải lên s3://${bucket}/${s3Key}...`);
  await s3.send(new PutObjectCommand({
    Bucket: bucket,
    Key: s3Key,
    Body: fs.createReadStream(tmpFile),
    ContentType: 'application/gzip',
  }));

  fs.unlinkSync(tmpFile);
  console.log(`[db:backup] Sao lưu thành công: s3://${bucket}/${s3Key}`);
}

main().catch((err) => {
  console.error('[db:backup] Lỗi:', err.message);
  process.exit(1);
});
