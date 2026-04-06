import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';
import { getProjectRoot } from '../config/loadConfig.js';
import type { FewShotExample, PostFormat } from '../types/domain.js';

export function loadExamples(): FewShotExample[] {
  const filePath = resolve(getProjectRoot(), 'examples.json');
  if (!existsSync(filePath)) return [];
  try {
    const raw = JSON.parse(readFileSync(filePath, 'utf-8')) as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (e): e is FewShotExample =>
        typeof e === 'object' && e !== null && typeof (e as FewShotExample).text === 'string',
    );
  } catch {
    return [];
  }
}

export function pickExamples(
  examples: FewShotExample[],
  format: PostFormat,
  max = 2,
): FewShotExample[] {
  const formatMatch = examples.filter((e) => e.format === format);
  const source = formatMatch.length > 0 ? formatMatch : examples;
  return source.slice(0, max);
}
