import type Database from 'better-sqlite3';
import { nanoid } from 'nanoid';
import type { RunRecord, RunCommand, RunStatus, RunRepository } from '../../types/domain.js';

interface RunRow {
  id: string;
  command: string;
  status: string;
  posts_attempted: number;
  posts_published: number;
  error: string | null;
  created_at: string;
}

function rowToRecord(row: RunRow): RunRecord {
  return {
    id: row.id,
    command: row.command as RunCommand,
    status: row.status as RunStatus,
    postsAttempted: row.posts_attempted,
    postsPublished: row.posts_published,
    error: row.error ?? undefined,
    createdAt: row.created_at,
  };
}

export function createRunRepository(db: Database.Database): RunRepository {
  const insertStmt = db.prepare(
    'INSERT INTO runs (id, command, status, posts_attempted, posts_published, error, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  const findRecentStmt = db.prepare<[number], RunRow>(
    'SELECT * FROM runs ORDER BY created_at DESC LIMIT ?'
  );

  return {
    insert(data: Omit<RunRecord, 'id' | 'createdAt'>): RunRecord {
      const record: RunRecord = {
        id: nanoid(),
        command: data.command,
        status: data.status,
        postsAttempted: data.postsAttempted,
        postsPublished: data.postsPublished,
        error: data.error,
        createdAt: new Date().toISOString(),
      };
      insertStmt.run(
        record.id,
        record.command,
        record.status,
        record.postsAttempted,
        record.postsPublished,
        record.error ?? null,
        record.createdAt
      );
      return record;
    },

    findRecent(limit: number): RunRecord[] {
      return findRecentStmt.all(limit).map(rowToRecord);
    },
  };
}
