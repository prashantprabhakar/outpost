import type Database from 'better-sqlite3';
import { nanoid } from 'nanoid';
import type { Topic, TopicCategory, TopicRepository } from '../../types/domain.js';

interface TopicRow {
  id: string;
  title: string;
  category: string;
  tags: string | null;
  created_at: string;
}

function rowToTopic(row: TopicRow): Topic {
  return {
    id: row.id,
    title: row.title,
    category: row.category as TopicCategory,
    tags: row.tags ? (JSON.parse(row.tags) as string[]) : undefined,
    createdAt: row.created_at,
  };
}

export function createTopicRepository(db: Database.Database): TopicRepository {
  const findAll = db.prepare<[], TopicRow>('SELECT * FROM topics ORDER BY created_at DESC');
  const findById = db.prepare<[string], TopicRow>('SELECT * FROM topics WHERE id = ?');
  const insertStmt = db.prepare(
    'INSERT INTO topics (id, title, category, tags, created_at) VALUES (?, ?, ?, ?, ?)'
  );
  const deleteStmt = db.prepare('DELETE FROM topics WHERE id = ?');

  return {
    findAll(): Topic[] {
      return findAll.all().map(rowToTopic);
    },

    findById(id: string): Topic | undefined {
      const row = findById.get(id);
      return row ? rowToTopic(row) : undefined;
    },

    insert(data: Omit<Topic, 'id' | 'createdAt'>): Topic {
      const topic: Topic = {
        id: nanoid(),
        title: data.title,
        category: data.category,
        tags: data.tags,
        createdAt: new Date().toISOString(),
      };
      insertStmt.run(
        topic.id,
        topic.title,
        topic.category,
        topic.tags ? JSON.stringify(topic.tags) : null,
        topic.createdAt
      );
      return topic;
    },

    deleteById(id: string): boolean {
      const result = deleteStmt.run(id);
      return result.changes > 0;
    },
  };
}
