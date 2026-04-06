import type Database from 'better-sqlite3';
import { nanoid } from 'nanoid';
import type { Feedback, Platform } from '../../types/domain.js';

interface FeedbackRow {
  id: string;
  draft_id: string;
  platform: string;
  comment: string;
  rating: number | null;
  created_at: string;
}

function rowToFeedback(row: FeedbackRow): Feedback {
  return {
    id: row.id,
    draftId: row.draft_id,
    platform: row.platform as Platform,
    comment: row.comment,
    rating: row.rating ?? undefined,
    createdAt: row.created_at,
  };
}

export interface FeedbackRepository {
  insert(data: Omit<Feedback, 'id' | 'createdAt'>): Feedback;
  findByDraftId(draftId: string): Feedback[];
  findAll(): Feedback[];
}

export function createFeedbackRepository(db: Database.Database): FeedbackRepository {
  const insertStmt = db.prepare(
    'INSERT INTO feedback (id, draft_id, platform, comment, rating, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  );
  const findByDraftIdStmt = db.prepare<[string], FeedbackRow>(
    'SELECT * FROM feedback WHERE draft_id = ? ORDER BY created_at DESC'
  );
  const findAllStmt = db.prepare<[], FeedbackRow>(
    'SELECT * FROM feedback ORDER BY created_at DESC'
  );

  return {
    insert(data: Omit<Feedback, 'id' | 'createdAt'>): Feedback {
      const feedback: Feedback = {
        id: nanoid(),
        draftId: data.draftId,
        platform: data.platform,
        comment: data.comment,
        rating: data.rating,
        createdAt: new Date().toISOString(),
      };
      insertStmt.run(
        feedback.id,
        feedback.draftId,
        feedback.platform,
        feedback.comment,
        feedback.rating ?? null,
        feedback.createdAt
      );
      return feedback;
    },

    findByDraftId(draftId: string): Feedback[] {
      return findByDraftIdStmt.all(draftId).map(rowToFeedback);
    },

    findAll(): Feedback[] {
      return findAllStmt.all().map(rowToFeedback);
    },
  };
}
