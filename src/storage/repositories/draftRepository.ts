import type Database from 'better-sqlite3';
import { nanoid } from 'nanoid';
import type { Draft, DraftStatus, Platform, PostFormat, DraftRepository } from '../../types/domain.js';

interface DraftRow {
  id: string;
  topic_id: string;
  topic_title: string;
  platform: string;
  format: string;
  content: string;
  status: string;
  reason: string | null;
  created_at: string;
}

function rowToDraft(row: DraftRow): Draft {
  return {
    id: row.id,
    topicId: row.topic_id,
    topicTitle: row.topic_title,
    platform: row.platform as Platform,
    format: row.format as PostFormat,
    content: row.content,
    status: row.status as DraftStatus,
    reason: row.reason ?? undefined,
    createdAt: row.created_at,
  };
}

export function createDraftRepository(db: Database.Database): DraftRepository {
  const findAllStmt = db.prepare<[], DraftRow>('SELECT * FROM drafts ORDER BY created_at DESC');
  const findByIdStmt = db.prepare<[string], DraftRow>('SELECT * FROM drafts WHERE id = ?');
  const findByStatusStmt = db.prepare<[string], DraftRow>(
    'SELECT * FROM drafts WHERE status = ? ORDER BY created_at DESC',
  );
  const findRecentStmt = db.prepare<[number], DraftRow>(
    'SELECT * FROM drafts ORDER BY created_at DESC LIMIT ?',
  );
  const insertStmt = db.prepare(
    'INSERT INTO drafts (id, topic_id, topic_title, platform, format, content, status, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  const updateStatusStmt = db.prepare('UPDATE drafts SET status = ?, reason = ? WHERE id = ?');
  const updateContentStmt = db.prepare('UPDATE drafts SET content = ? WHERE id = ?');

  return {
    findAll(): Draft[] {
      return findAllStmt.all().map(rowToDraft);
    },

    findById(id: string): Draft | undefined {
      const row = findByIdStmt.get(id);
      return row ? rowToDraft(row) : undefined;
    },

    findByStatus(status: DraftStatus): Draft[] {
      return findByStatusStmt.all(status).map(rowToDraft);
    },

    findRecent(limit: number): Draft[] {
      return findRecentStmt.all(limit).map(rowToDraft);
    },

    insert(data: Omit<Draft, 'id' | 'createdAt'>): Draft {
      const draft: Draft = {
        id: nanoid(),
        topicId: data.topicId,
        topicTitle: data.topicTitle,
        platform: data.platform,
        format: data.format,
        content: data.content,
        status: data.status,
        reason: data.reason,
        createdAt: new Date().toISOString(),
      };
      insertStmt.run(
        draft.id,
        draft.topicId,
        draft.topicTitle,
        draft.platform,
        draft.format,
        draft.content,
        draft.status,
        draft.reason ?? null,
        draft.createdAt,
      );
      return draft;
    },

    updateStatus(id: string, status: DraftStatus, reason?: string): boolean {
      const result = updateStatusStmt.run(status, reason ?? null, id);
      return result.changes > 0;
    },

    updateContent(id: string, content: string): boolean {
      const result = updateContentStmt.run(content, id);
      return result.changes > 0;
    },
  };
}
