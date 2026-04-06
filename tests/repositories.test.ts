import { describe, it, expect, beforeEach } from 'vitest';
import { createMemoryDb } from '../src/storage/db.js';
import { buildRepositories } from '../src/storage/buildRepositories.js';
import type Database from 'better-sqlite3';
import type { Repositories } from '../src/types/domain.js';

let db: Database.Database;
let repos: Repositories;

beforeEach(() => {
  db = createMemoryDb();
  repos = buildRepositories(db);
});

describe('topicRepository', () => {
  it('inserts and finds a topic', () => {
    const topic = repos.topics.insert({ title: 'Test topic', category: 'ai' });
    expect(topic.id).toBeTruthy();
    expect(topic.title).toBe('Test topic');

    const found = repos.topics.findById(topic.id);
    expect(found).toBeDefined();
    expect(found!.title).toBe('Test topic');
  });

  it('findAll returns all topics', () => {
    repos.topics.insert({ title: 'A', category: 'ai' });
    repos.topics.insert({ title: 'B', category: 'systems' });
    expect(repos.topics.findAll()).toHaveLength(2);
  });

  it('deleteById removes the topic', () => {
    const t = repos.topics.insert({ title: 'To delete', category: 'career' });
    expect(repos.topics.deleteById(t.id)).toBe(true);
    expect(repos.topics.findById(t.id)).toBeUndefined();
  });

  it('deleteById returns false for non-existent id', () => {
    expect(repos.topics.deleteById('nonexistent')).toBe(false);
  });
});

describe('draftRepository', () => {
  it('inserts and retrieves a draft', () => {
    const topic = repos.topics.insert({ title: 'Topic', category: 'ai' });
    const draft = repos.drafts.insert({
      topicId: topic.id,
      topicTitle: topic.title,
      platform: 'linkedin',
      content: 'Some content',
      status: 'generated',
    });

    expect(draft.id).toBeTruthy();
    expect(draft.status).toBe('generated');

    const found = repos.drafts.findById(draft.id);
    expect(found).toBeDefined();
  });

  it('findByStatus filters correctly', () => {
    const topic = repos.topics.insert({ title: 'T', category: 'ai' });
    repos.drafts.insert({ topicId: topic.id, topicTitle: 'T', platform: 'linkedin', content: 'c1', status: 'generated' });
    repos.drafts.insert({ topicId: topic.id, topicTitle: 'T', platform: 'x', content: 'c2', status: 'published' });

    expect(repos.drafts.findByStatus('generated')).toHaveLength(1);
    expect(repos.drafts.findByStatus('published')).toHaveLength(1);
    expect(repos.drafts.findByStatus('rejected')).toHaveLength(0);
  });

  it('updateStatus changes the draft status', () => {
    const topic = repos.topics.insert({ title: 'T', category: 'ai' });
    const draft = repos.drafts.insert({ topicId: topic.id, topicTitle: 'T', platform: 'linkedin', content: 'c', status: 'generated' });

    expect(repos.drafts.updateStatus(draft.id, 'published')).toBe(true);
    const updated = repos.drafts.findById(draft.id);
    expect(updated!.status).toBe('published');
  });

  it('findRecent respects limit', () => {
    const topic = repos.topics.insert({ title: 'T', category: 'ai' });
    for (let i = 0; i < 5; i++) {
      repos.drafts.insert({ topicId: topic.id, topicTitle: 'T', platform: 'x', content: `c${i}`, status: 'generated' });
    }
    expect(repos.drafts.findRecent(3)).toHaveLength(3);
  });
});

describe('publicationRepository', () => {
  it('inserts and retrieves by draftId', () => {
    const topic = repos.topics.insert({ title: 'T', category: 'ai' });
    const draft = repos.drafts.insert({ topicId: topic.id, topicTitle: 'T', platform: 'x', content: 'c', status: 'generated' });

    const pub = repos.publications.insert({
      draftId: draft.id,
      platform: 'x',
      status: 'published',
      postUrl: 'https://x.com/status/123',
    });

    expect(pub.id).toBeTruthy();
    const found = repos.publications.findByDraftId(draft.id);
    expect(found).toBeDefined();
    expect(found!.postUrl).toBe('https://x.com/status/123');
  });
});
