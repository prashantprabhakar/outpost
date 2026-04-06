import { describe, it, expect } from 'vitest';
import { pickTopics } from '../src/topics/topicSelector.js';
import type { Topic } from '../src/types/domain.js';

function makeTopic(id: string, title: string): Topic {
  return { id, title, category: 'ai', createdAt: new Date().toISOString() };
}

const topics = [
  makeTopic('1', 'What is RAG?'),
  makeTopic('2', 'What is an MCP server?'),
  makeTopic('3', 'Prompt engineering'),
  makeTopic('4', 'Fine-tuning basics'),
  makeTopic('5', 'LLM evaluation'),
];

describe('pickTopics', () => {
  it('picks the requested number of topics', () => {
    const picked = pickTopics(topics, [], 2);
    expect(picked).toHaveLength(2);
  });

  it('avoids recently used topics when pool allows', () => {
    const recent = ['1', '2', '3'];
    const picked = pickTopics(topics, recent, 2);
    const pickedIds = picked.map((t) => t.id);
    // Should prefer fresh topics 4 and 5
    expect(pickedIds.some((id) => ['1', '2', '3'].includes(id))).toBe(false);
  });

  it('falls back to all topics if not enough fresh ones', () => {
    const recent = ['1', '2', '3', '4', '5'];
    const picked = pickTopics(topics, recent, 2);
    expect(picked).toHaveLength(2);
  });

  it('returns fewer than requested if not enough topics exist', () => {
    const small = topics.slice(0, 1);
    const picked = pickTopics(small, [], 3);
    expect(picked).toHaveLength(1);
  });

  it('throws when no topics exist', () => {
    expect(() => pickTopics([], [], 1)).toThrow(/No topics/);
  });
});
