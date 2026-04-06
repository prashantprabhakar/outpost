import type Database from 'better-sqlite3';

export const migration001 = {
  version: 1,
  up(db: Database.Database): void {
    db.exec(`
      CREATE TABLE topics (
        id          TEXT PRIMARY KEY,
        title       TEXT NOT NULL,
        category    TEXT NOT NULL CHECK(category IN ('ai','software-engineering','career','systems')),
        tags        TEXT,
        created_at  TEXT NOT NULL
      );

      CREATE TABLE drafts (
        id           TEXT PRIMARY KEY,
        topic_id     TEXT NOT NULL REFERENCES topics(id),
        topic_title  TEXT NOT NULL,
        platform     TEXT NOT NULL CHECK(platform IN ('linkedin','x')),
        content      TEXT NOT NULL,
        status       TEXT NOT NULL CHECK(status IN ('generated','rejected','published')) DEFAULT 'generated',
        reason       TEXT,
        created_at   TEXT NOT NULL
      );

      CREATE INDEX idx_drafts_status     ON drafts(status);
      CREATE INDEX idx_drafts_created_at ON drafts(created_at DESC);
      CREATE INDEX idx_drafts_topic_id   ON drafts(topic_id);

      CREATE TABLE publications (
        id           TEXT PRIMARY KEY,
        draft_id     TEXT NOT NULL REFERENCES drafts(id),
        platform     TEXT NOT NULL CHECK(platform IN ('linkedin','x')),
        status       TEXT NOT NULL CHECK(status IN ('published','failed')),
        post_url     TEXT,
        external_id  TEXT,
        error        TEXT,
        created_at   TEXT NOT NULL
      );

      CREATE INDEX idx_publications_draft_id ON publications(draft_id);

      CREATE TABLE runs (
        id               TEXT PRIMARY KEY,
        command          TEXT NOT NULL CHECK(command IN ('init','generate','publish','run-daily')),
        status           TEXT NOT NULL CHECK(status IN ('ok','failed')),
        posts_attempted  INTEGER NOT NULL DEFAULT 0,
        posts_published  INTEGER NOT NULL DEFAULT 0,
        error            TEXT,
        created_at       TEXT NOT NULL
      );

      CREATE INDEX idx_runs_created_at ON runs(created_at DESC);

      CREATE TABLE feedback (
        id         TEXT PRIMARY KEY,
        draft_id   TEXT NOT NULL REFERENCES drafts(id),
        platform   TEXT NOT NULL CHECK(platform IN ('linkedin','x')),
        comment    TEXT NOT NULL,
        rating     INTEGER CHECK(rating BETWEEN 1 AND 5),
        created_at TEXT NOT NULL
      );

      CREATE INDEX idx_feedback_draft_id ON feedback(draft_id);
    `);
  },
};
