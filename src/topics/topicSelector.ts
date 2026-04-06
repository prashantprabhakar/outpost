import type { Topic } from '../types/domain.js';

/**
 * Pick N topics, avoiding those used recently (by topicId).
 * Falls back to all topics if not enough unused ones are available.
 */
export function pickTopics(
  allTopics: Topic[],
  recentTopicIds: string[],
  count: number
): Topic[] {
  if (allTopics.length === 0) {
    throw new Error('No topics available. Add topics with "npm run cli add-topic".');
  }

  const recentSet = new Set(recentTopicIds);
  const fresh = allTopics.filter((t) => !recentSet.has(t.id));
  const pool = fresh.length >= count ? fresh : allTopics;

  // Shuffle pool and pick N
  const shuffled = [...pool].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, Math.min(count, shuffled.length));
}
