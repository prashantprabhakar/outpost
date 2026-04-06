import type Database from 'better-sqlite3';
import { nanoid } from 'nanoid';
import type { PublicationRecord, PublicationStatus, Platform, PublicationRepository } from '../../types/domain.js';

interface PublicationRow {
  id: string;
  draft_id: string;
  platform: string;
  status: string;
  post_url: string | null;
  external_id: string | null;
  error: string | null;
  created_at: string;
}

function rowToRecord(row: PublicationRow): PublicationRecord {
  return {
    id: row.id,
    draftId: row.draft_id,
    platform: row.platform as Platform,
    status: row.status as PublicationStatus,
    postUrl: row.post_url ?? undefined,
    externalId: row.external_id ?? undefined,
    error: row.error ?? undefined,
    createdAt: row.created_at,
  };
}

export function createPublicationRepository(db: Database.Database): PublicationRepository {
  const findAllStmt = db.prepare<[], PublicationRow>(
    'SELECT * FROM publications ORDER BY created_at DESC'
  );
  const findByDraftIdStmt = db.prepare<[string], PublicationRow>(
    'SELECT * FROM publications WHERE draft_id = ? ORDER BY created_at DESC LIMIT 1'
  );
  const insertStmt = db.prepare(
    'INSERT INTO publications (id, draft_id, platform, status, post_url, external_id, error, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  );

  return {
    findAll(): PublicationRecord[] {
      return findAllStmt.all().map(rowToRecord);
    },

    findByDraftId(draftId: string): PublicationRecord | undefined {
      const row = findByDraftIdStmt.get(draftId);
      return row ? rowToRecord(row) : undefined;
    },

    insert(data: Omit<PublicationRecord, 'id' | 'createdAt'>): PublicationRecord {
      const record: PublicationRecord = {
        id: nanoid(),
        draftId: data.draftId,
        platform: data.platform,
        status: data.status,
        postUrl: data.postUrl,
        externalId: data.externalId,
        error: data.error,
        createdAt: new Date().toISOString(),
      };
      insertStmt.run(
        record.id,
        record.draftId,
        record.platform,
        record.status,
        record.postUrl ?? null,
        record.externalId ?? null,
        record.error ?? null,
        record.createdAt
      );
      return record;
    },
  };
}
