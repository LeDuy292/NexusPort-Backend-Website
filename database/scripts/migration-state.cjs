'use strict';

const migrationKey = file => file.slice(0, 12);
const migrationName = file => file.replace(/\.sql$/, '');
const fileIdentity = file => 'file:' + migrationName(file);

function pendingMigrations(files, versions) {
  const applied = new Set([...versions].map(v => String(v).trim()));
  return files.filter(file => {
    if (!file.endsWith('.sql')) return false;
    const key = migrationKey(file);
    if (applied.has(fileIdentity(file))) return false;
    if (file === '20261012_005_reefer_power_management.sql' && applied.has('005')) return false;
    // Old installations recorded only a date/sequence. New applications also
    // record the full filename, so colliding historical sequence numbers cannot
    // hide the second file when both are being applied for the first time.
    const hasFileRecords = [...applied].some(v => v.startsWith('file:' + key + '_'));
    if (hasFileRecords) return true;
    return !applied.has(key) && !applied.has(migrationName(file));
  }).sort();
}

function bootstrapSql(sql) {
  // pg_attver is provider-specific dump metadata, not portable PostgreSQL DDL.
  return sql.split(/\r?\n/).filter(line =>
    !/^\\(?:un)?restrict\s/.test(line) &&
    !/^ALTER TABLE .* ALTER COLUMN .* SET \(pg_attver=\d+\);\s*$/.test(line)
  ).join('\n');
}

async function recordMigration(client, file, description = file) {
  for (const version of [migrationKey(file), fileIdentity(file)]) {
    await client.query(
      'INSERT INTO nexusport_schema_versions(version, description) VALUES ($1, $2) ON CONFLICT (version) DO NOTHING',
      [version, description],
    );
  }
}

async function applyMigration(client, file, sql) {
  // Keep shipped migrations untouched. Their outer transaction is owned here so
  // successful DDL and both ledger aliases always commit or roll back together.
  const body = sql.replace(/^\s*(?:BEGIN|COMMIT);[\t ]*(?:--[^\n]*)?$/gim, '');
  await client.query('BEGIN');
  try {
    let preserveGates = false;
    if (file === '20261110_034_seed_standard_gates.sql') {
      const result = await client.query(`SELECT
        EXISTS(SELECT 1 FROM nexusport_schema_versions WHERE version='20261025_022') AND
        (SELECT count(DISTINCT code) FROM gates WHERE code IN ('GATE-01','GATE-02') AND is_active=true)=2 AS preserve`);
      preserveGates = result.rows[0]?.preserve === true;
    }
    if (!preserveGates) await client.query(body);
    await recordMigration(client, file, preserveGates ? 'Preserved canonical GATE-01/GATE-02; legacy gate seed superseded by 20261025_022' : file);
    const verified = await client.query('SELECT 1 FROM nexusport_schema_versions WHERE version=$1', [fileIdentity(file)]);
    if (!verified.rowCount) throw new Error(`Migration did not record its version: ${file}`);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  }
}

module.exports = { migrationKey, migrationName, pendingMigrations, bootstrapSql, recordMigration, applyMigration };
