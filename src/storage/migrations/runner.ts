import type Database from 'better-sqlite3';
import { migration001 } from './001_initial.js';
import { migration002 } from './002_add_format_to_drafts.js';

const migrations = [migration001, migration002];

export function runMigrations(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version    INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL
    )
  `);

  const getApplied = db.prepare<[], { version: number }>(
    'SELECT version FROM schema_migrations ORDER BY version'
  );
  const applied = new Set(getApplied.all().map((r) => r.version));

  const insert = db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)');

  for (const migration of migrations) {
    if (!applied.has(migration.version)) {
      const run = db.transaction(() => {
        migration.up(db);
        insert.run(migration.version, new Date().toISOString());
      });
      run();
    }
  }
}
