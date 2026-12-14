import { readFile, readdir } from 'fs/promises';
import pool from '../infrastructure/database/db';
import { main } from './migrate';

jest.mock('fs/promises', () => ({ readdir: jest.fn(), readFile: jest.fn() }));
jest.mock('../infrastructure/database/db', () => ({ __esModule: true, default: { connect: jest.fn() } }));

const file = '20261206_081_eport_ai_document_check.sql';
const version = '20261206_081';

describe('migration version tracking', () => {
  const originalArgv = process.argv;
  let recorded: boolean;
  let query: jest.Mock;
  let release: jest.Mock;

  beforeEach(() => {
    process.argv = [...originalArgv, '--apply'];
    recorded = false;
    query = jest.fn(async (sql: string) => {
      if (sql === 'SELECT version FROM nexusport_schema_versions') {
        return { rows: recorded ? [{ version }] : [] };
      }
      if (sql.startsWith('INSERT INTO nexusport_schema_versions')) recorded = true;
      return { rows: [], rowCount: recorded ? 1 : 0 };
    });
    release = jest.fn();
    (pool.connect as jest.Mock).mockResolvedValue({ query, release });
    (readdir as jest.Mock).mockResolvedValue([file]);
    (readFile as jest.Mock).mockResolvedValue('CREATE TABLE IF NOT EXISTS eport_doc_orders (id uuid);');
    jest.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    process.argv = originalArgv;
    jest.restoreAllMocks();
  });

  it('records 081 transactionally and skips it on the next run', async () => {
    await main();
    const statements = query.mock.calls.map(([sql]) => sql as string);
    const insert = statements.findIndex(sql => sql.startsWith('INSERT INTO nexusport_schema_versions'));
    expect(statements.indexOf('BEGIN')).toBeLessThan(insert);
    expect(statements.indexOf('COMMIT')).toBeGreaterThan(insert);
    expect(query.mock.calls[insert][1]).toEqual([version, expect.any(String)]);
    expect(statements).toContain('SELECT 1 FROM nexusport_schema_versions WHERE version=$1');
    await main();
    expect(readFile).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledTimes(2);
  });

  it('rolls back without recording or committing when SQL fails', async () => {
    const execute = query.getMockImplementation()!;
    query.mockImplementation(async (sql: string) => {
      if (sql.startsWith('CREATE TABLE')) throw new Error('DDL failed');
      return execute(sql);
    });
    await expect(main()).rejects.toThrow('DDL failed');
    expect(recorded).toBe(false);
    expect(query).not.toHaveBeenCalledWith('COMMIT');
    expect(query).toHaveBeenCalledWith('ROLLBACK');
    expect(release).toHaveBeenCalled();
  });

  it('also tracks migrations that omit their own ledger insert', async () => {
    (readdir as jest.Mock).mockResolvedValue(['20261206_080_yard_positions.sql']);
    await main();
    expect(recorded).toBe(true);
    expect(query).toHaveBeenCalledWith('COMMIT');
  });

  it('rolls back if the full migration identity cannot be verified', async () => {
    const execute = query.getMockImplementation()!;
    query.mockImplementation(async (sql: string, params?: unknown[]) => {
      if (sql.startsWith('SELECT 1 FROM nexusport_schema_versions')) return {rows:[],rowCount:0};
      return execute(sql, params);
    });
    await expect(main()).rejects.toThrow('Migration did not record its version');
    expect(query).not.toHaveBeenCalledWith('COMMIT');
    expect(query).toHaveBeenCalledWith('ROLLBACK');
  });
});
