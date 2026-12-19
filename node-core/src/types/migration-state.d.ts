// The shared CommonJS helper lives outside Node Core's TypeScript source tree.
declare module '*database/scripts/migration-state.cjs' {
  type MigrationClient = {
    query(sql: string, parameters?: unknown[]): Promise<{
      rows: Record<string, unknown>[];
      rowCount: number | null;
    }>;
  };

  export function migrationKey(file: string): string;
  export function migrationName(file: string): string;
  export function pendingMigrations(files: readonly string[], versions: Iterable<string>): string[];
  export function bootstrapSql(sql: string): string;
  export function recordMigration(client: MigrationClient, file: string, description?: string): Promise<void>;
  export function applyMigration(client: MigrationClient, file: string, sql: string): Promise<void>;
}
