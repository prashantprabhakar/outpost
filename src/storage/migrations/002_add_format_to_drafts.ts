import type Database from 'better-sqlite3';

export const migration002 = {
  version: 2,
  up(db: Database.Database): void {
    // Add format column with default so existing rows stay valid
    db.exec(`ALTER TABLE drafts ADD COLUMN format TEXT NOT NULL DEFAULT 'standard'`);

    // SQLite doesn't support modifying CHECK constraints in-place.
    // Recreate drafts with the updated status constraint to include 'approved'.
    db.exec(`
      CREATE TABLE drafts_new (
        id           TEXT PRIMARY KEY,
        topic_id     TEXT NOT NULL REFERENCES topics(id),
        topic_title  TEXT NOT NULL,
        platform     TEXT NOT NULL CHECK(platform IN ('linkedin','x')),
        format       TEXT NOT NULL DEFAULT 'standard',
        content      TEXT NOT NULL,
        status       TEXT NOT NULL CHECK(status IN ('generated','approved','rejected','published')) DEFAULT 'generated',
        reason       TEXT,
        created_at   TEXT NOT NULL
      );

      INSERT INTO drafts_new SELECT id, topic_id, topic_title, platform, format, content, status, reason, created_at FROM drafts;

      DROP TABLE drafts;
      ALTER TABLE drafts_new RENAME TO drafts;

      CREATE INDEX idx_drafts_status     ON drafts(status);
      CREATE INDEX idx_drafts_created_at ON drafts(created_at DESC);
      CREATE INDEX idx_drafts_topic_id   ON drafts(topic_id);
    `);
  },
};
