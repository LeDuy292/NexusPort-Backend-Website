'use strict';
const { pendingMigrations, bootstrapSql, applyMigration } = require('../database/scripts/migration-state.cjs');

test('portable bootstrap removes only provider metadata and psql guards', () => {
  const sql = '\\restrict abc\nALTER TABLE ONLY public.box ALTER COLUMN id SET (pg_attver=42);\nCREATE TABLE box(id uuid);\nALTER TABLE box ALTER COLUMN id SET NOT NULL;\n\\unrestrict abc';
  const result = bootstrapSql(sql);
  expect(result).toContain('CREATE TABLE box(id uuid)');
  expect(result).toContain('ALTER TABLE box ALTER COLUMN id SET NOT NULL');
  expect(result).not.toMatch(/pg_attver|\\restrict|\\unrestrict/);
});

test('legacy full names and short identities agree, without losing a second file with the same sequence', () => {
  const first='20261120_059_consolidate.sql', second='20261120_059_restore.sql';
  expect(pendingMigrations([first,second],new Set())).toEqual([first,second]);
  expect(pendingMigrations([first,second],new Set(['20261120_059']))).toEqual([]);
  expect(pendingMigrations([first,second],new Set(['20261120_059',first.slice(0,-4)]))).toEqual([]);
  expect(pendingMigrations([first,second],new Set(['20261120_059','file:'+first.slice(0,-4)]))).toEqual([second]);
  expect(pendingMigrations(['20261206_056_visits.sql'],new Set(['20261206_056_visits']))).toEqual([]);
  expect(pendingMigrations(['20261012_005_reefer_power_management.sql'],new Set(['005']))).toEqual([]);
});

test('DDL and both version aliases commit together, including files that have their own transaction', async () => {
  const client={query:jest.fn(async()=>({rowCount:1,rows:[]}))};
  await applyMigration(client,'20261206_056_visits.sql','-- shipped file\nBEGIN;\nCREATE TABLE visits(id uuid);\nCOMMIT;');
  expect(client.query.mock.calls[0]).toEqual(['BEGIN']);
  expect(client.query.mock.calls[1][0]).not.toMatch(/^BEGIN;|^COMMIT;/m);
  const aliases=client.query.mock.calls.filter(([sql])=>sql.startsWith('INSERT INTO')).map(([,args])=>args[0]);
  expect(aliases).toEqual(['20261206_056','file:20261206_056_visits']);
  expect(client.query.mock.calls.at(-1)).toEqual(['COMMIT']);
});

test('a ledger failure rolls back DDL and is not silently skipped', async () => {
  const client={query:jest.fn(async sql=>{
    if(sql.startsWith('INSERT INTO'))throw Error('ledger unavailable');
    return {rowCount:1,rows:[]};
  })};
  await expect(applyMigration(client,'20261206_057_damage.sql','BEGIN;\nCREATE TABLE damage(id uuid);\nCOMMIT;')).rejects.toThrow('ledger unavailable');
  expect(client.query).not.toHaveBeenCalledWith('COMMIT');
  expect(client.query.mock.calls.at(-1)).toEqual(['ROLLBACK']);
});

test('both runners preserve the canonical gates instead of reopening legacy GATE-03', async () => {
  const client={query:jest.fn(async sql=>({rowCount:1,rows:sql.includes('AS preserve')?[{preserve:true}]:[]}))};
  await applyMigration(client,'20261110_034_seed_standard_gates.sql',"INSERT INTO gates(code) VALUES('GATE-03');");
  expect(client.query.mock.calls.some(([sql])=>sql.includes("VALUES('GATE-03')"))).toBe(false);
  expect(client.query.mock.calls.at(-1)).toEqual(['COMMIT']);
});
