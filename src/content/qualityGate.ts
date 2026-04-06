import type { AppConfig, Draft, Platform, PostFormat } from '../types/domain.js';

function normalize(input: string): string {
  return input.toLowerCase().replace(/\s+/g, ' ').trim();
}

export function validateDraft(input: {
  draft: string;
  platform: Platform;
  format?: PostFormat;
  config: AppConfig;
  recentDrafts: Draft[];
}): { pass: true } | { pass: false; reason: string } {
  const { draft, platform, format = 'standard', config, recentDrafts } = input;
  const limit = platform === 'x' ? config.limits.x : config.limits.linkedin;
  const normalized = normalize(draft);

  // hot-take and question are intentionally short — use a lower min
  const minLength = format === 'hot-take' || format === 'question' ? 60 : limit.min;

  if (draft.length < minLength) {
    return { pass: false, reason: `Draft is too short for ${platform} (${format} format).` };
  }

  if (draft.length > limit.max) {
    return { pass: false, reason: `Draft is too long for ${platform}.` };
  }

  const leakedMeta = [
    'prompt seed',
    'you are writing as',
    'role:',
    'structure:',
    'tone:',
    'language:',
    'format: standard',
    'format: hot-take',
  ];
  if (leakedMeta.some((token) => normalized.includes(token))) {
    return { pass: false, reason: 'Draft contains generation metadata and is not publish-ready.' };
  }

  if (draft.includes('...')) {
    return { pass: false, reason: 'Draft appears truncated and should be regenerated.' };
  }

  // question format is all about the question; hot-take ends with "Agree?" etc — skip engagement checks
  if (format !== 'hot-take' && format !== 'question') {
    if (!draft.includes('?')) {
      return { pass: false, reason: 'Draft should include a question to improve engagement.' };
    }

    if (platform === 'linkedin' && !draft.includes('\n\n')) {
      return {
        pass: false,
        reason: 'LinkedIn draft should have paragraph breaks for readability.',
      };
    }
  }

  const duplicate = recentDrafts.some((d) => normalize(d.content) === normalized);
  if (duplicate) {
    return { pass: false, reason: 'Draft appears duplicated from recent history.' };
  }

  const banned = ['guaranteed viral', 'hack the algorithm', 'spam'];
  if (banned.some((word) => normalized.includes(word))) {
    return { pass: false, reason: 'Draft failed safety language check.' };
  }

  return { pass: true };
}
