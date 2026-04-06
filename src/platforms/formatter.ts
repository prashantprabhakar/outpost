import type { AppConfig, Platform, PostFormat } from '../types/domain.js';

function trimToWordBoundary(input: string, max: number): string {
  if (input.length <= max) return input;
  const sliced = input.slice(0, max);
  const lastSpace = sliced.lastIndexOf(' ');
  return (lastSpace > 0 ? sliced.slice(0, lastSpace) : sliced).trim();
}

function compactLine(input: string, max: number): string {
  const compact = trimToWordBoundary(input.replace(/\s+/g, ' ').trim(), max)
    .replace(/[:;,\-\s]+$/g, '')
    .trim();
  if (!compact) return compact;
  if (/[.!?]$/.test(compact)) return compact;
  return `${compact}.`;
}

function cleanBase(base: string): string[] {
  return base
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .filter(
      (line) =>
        !/^(prompt seed|you are writing as|role:|structure:|tone:|language:)/i.test(line),
    );
}

function notMetaLine(line: string): boolean {
  return (
    !/^(actionable takeaway|tradeoff|my rule of thumb)/i.test(line) && !/\?$/.test(line)
  );
}

function pickFirst(
  lines: string[],
  predicate: (line: string) => boolean,
  fallback: string,
): string {
  return lines.find(predicate) ?? fallback;
}

// ---------------------------------------------------------------------------
// Thread — split on "---" separator, number tweets, store as one block
// ---------------------------------------------------------------------------

function formatThread(base: string, hashtagsEnabled: boolean, maxPerTweet: number): string {
  const tweets = base
    .split(/^---$/m)
    .map((t) => t.trim())
    .filter(Boolean);

  if (tweets.length === 0) return base;

  const numbered = tweets.map((tweet, i) => {
    const prefix = `${i + 1}/${tweets.length} `;
    return trimToWordBoundary(`${prefix}${tweet}`, maxPerTweet);
  });

  const hashtags = hashtagsEnabled ? '\n\n#SoftwareEngineering #AI' : '';
  return `${numbered.join('\n\n')}${hashtags}`;
}

// ---------------------------------------------------------------------------
// Passthrough — minimal processing, just clean + limit
// Used for hot-take and question (short, punchy — don't restructure them)
// ---------------------------------------------------------------------------

function formatPassthrough(base: string, hashtagsEnabled: boolean, max: number): string {
  const cleaned = base.replace(/\n{3,}/g, '\n\n').trim();
  const hashtags = hashtagsEnabled ? '\n\n#SoftwareEngineering #AI' : '';
  return trimToWordBoundary(`${cleaned}${hashtags}`, max);
}

// ---------------------------------------------------------------------------
// Standard LinkedIn — section-picking logic
// ---------------------------------------------------------------------------

function formatStandardLinkedIn(
  lines: string[],
  hashtagsEnabled: boolean,
  max: number,
): string {
  const hook = pickFirst(lines, notMetaLine, 'A practical software engineering lesson.');
  const explanation = pickFirst(
    lines,
    (line) => notMetaLine(line) && line !== hook,
    'Here is the plain-English version.',
  );
  const example = pickFirst(
    lines,
    (line) => /^example:|^in production/i.test(line),
    'Example: start with one focused use case and validate on real data.',
  );
  const takeaway =
    lines.find((line) => /takeaway|rule of thumb|actionable/i.test(line)) ??
    'Actionable takeaway: optimize for clarity and reliability before sophistication.';
  const question =
    lines.find((line) => /\?$/.test(line) && line !== hook && line !== explanation) ??
    'How would you apply this in your current project?';

  const body = Array.from(new Set([hook, explanation, example, takeaway, question])).join(
    '\n\n',
  );
  const hashtags = hashtagsEnabled ? '\n\n#SoftwareEngineering #AI #SystemDesign' : '';
  return trimToWordBoundary(`${body}${hashtags}`, max);
}

// ---------------------------------------------------------------------------
// Standard X — compact section-picking logic
// ---------------------------------------------------------------------------

function formatStandardX(lines: string[], hashtagsEnabled: boolean, max: number): string {
  const hook = pickFirst(lines, notMetaLine, 'Quick lesson from building AI systems:');
  const keyPoint = pickFirst(
    lines,
    (line) => notMetaLine(line) && line !== hook,
    'Start narrow, measure impact, then scale.',
  );
  const takeaway =
    lines.find((line) => /takeaway|rule of thumb|actionable/i.test(line)) ??
    'Reliability first. Sophistication second.';
  const question =
    lines.find((line) => /\?$/.test(line) && line !== hook && line !== keyPoint) ??
    'Agree or disagree?';

  const shortHook = compactLine(hook, 75);
  const shortKey = compactLine(keyPoint, 95);
  const shortTakeaway = compactLine(takeaway, 85);
  const shortQuestion = compactLine(question, 60).replace(/[.]$/, '?');

  const withTags = hashtagsEnabled ? '\n\n#SoftwareEngineering #AI' : '';
  const full = `${shortHook}\n\n${shortKey}\n${shortTakeaway}\n${shortQuestion}${withTags}`;
  if (full.length <= max) return full;

  const noTags = `${shortHook}\n\n${shortKey}\n${shortTakeaway}\n${shortQuestion}`;
  if (noTags.length <= max) return noTags;

  return trimToWordBoundary(
    `${compactLine(shortHook, 60)}\n${compactLine(shortTakeaway, 70)}\n${shortQuestion}`,
    max,
  );
}

// ---------------------------------------------------------------------------
// Structured — preserve LLM order, just clean and limit
// Used for comparison, tutorial, common-mistake
// ---------------------------------------------------------------------------

function formatStructured(base: string, hashtagsEnabled: boolean, max: number): string {
  const cleaned = base.replace(/\n{3,}/g, '\n\n').trim();
  const hashtags = hashtagsEnabled ? '\n\n#SoftwareEngineering #AI' : '';
  return trimToWordBoundary(`${cleaned}${hashtags}`, max);
}

// ---------------------------------------------------------------------------
// Main entry
// ---------------------------------------------------------------------------

export function formatForPlatform(
  base: string,
  platform: Platform,
  format: PostFormat,
  config: AppConfig,
): string {
  const { x, linkedin } = config.limits;

  // Thread only makes sense on X; on LinkedIn becomes a structured long post
  if (format === 'thread') {
    if (platform === 'x') {
      return formatThread(base, config.content.hashtagsEnabled, x.max);
    }
    return formatStructured(
      base.replace(/^---$/gm, '\n').replace(/\n{3,}/g, '\n\n'),
      config.content.hashtagsEnabled,
      linkedin.max,
    );
  }

  // Short punchy formats — don't restructure
  if (format === 'hot-take' || format === 'question') {
    const max = platform === 'x' ? x.max : linkedin.max;
    return formatPassthrough(base, config.content.hashtagsEnabled, max);
  }

  // Structured formats — preserve LLM order
  if (format === 'tutorial' || format === 'common-mistake' || format === 'comparison') {
    const max = platform === 'x' ? x.max : linkedin.max;
    return formatStructured(base, config.content.hashtagsEnabled, max);
  }

  // Standard format — section-picking logic
  const lines = cleanBase(base);
  if (platform === 'x') {
    return formatStandardX(lines, config.content.hashtagsEnabled, x.max);
  }
  return formatStandardLinkedIn(lines, config.content.hashtagsEnabled, linkedin.max);
}
