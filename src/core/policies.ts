import type { RunRecord, PublicationRecord } from '../types/domain.js';

/**
 * Check if the daily post limit has been reached.
 * Counts successful 'run-daily' or 'publish' runs from today (in the given timezone).
 */
export function checkDailyLimit(
  recentRuns: RunRecord[],
  postsPerDay: number,
  timezone: string
): boolean {
  const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: timezone }); // YYYY-MM-DD
  const todayPublished = recentRuns
    .filter((r) => r.status === 'ok' && r.postsPublished > 0)
    .filter((r) => {
      const runDate = new Date(r.createdAt).toLocaleDateString('en-CA', { timeZone: timezone });
      return runDate === todayStr;
    })
    .reduce((sum, r) => sum + r.postsPublished, 0);

  return todayPublished < postsPerDay;
}

/**
 * Check if the cooldown period has passed since the last publication.
 */
export function checkCooldown(
  recentPublications: PublicationRecord[],
  cooldownMinutes: number
): boolean {
  if (recentPublications.length === 0) return true;

  const lastPublished = recentPublications
    .filter((p) => p.status === 'published')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];

  if (!lastPublished) return true;

  const elapsed = Date.now() - new Date(lastPublished.createdAt).getTime();
  const cooldownMs = cooldownMinutes * 60 * 1000;
  return elapsed >= cooldownMs;
}
