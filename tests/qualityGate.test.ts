import { describe, it, expect } from 'vitest';
import { runQualityGate } from '../src/content/qualityGate.js';
import type { AppConfig } from '../src/types/domain.js';

const config: AppConfig = {
  postsPerDay: 1,
  enabledPlatforms: ['linkedin', 'x'],
  dryRun: true,
  mockPublish: true,
  linkedin: { minLength: 150, maxLength: 3000, hashtagsEnabled: true, maxHashtags: 5 },
  x: { minLength: 20, maxLength: 280, hashtagsEnabled: true, maxHashtags: 3, threadMode: false },
  tone: 'professional',
  persona: 'Senior engineer',
  timezone: 'Asia/Kolkata',
  cooldownMinutes: 60,
  recentTopicWindowDays: 14,
};

const longContent = 'A'.repeat(200) + ' This is a solid post about software engineering. #SE';

describe('runQualityGate', () => {
  it('passes valid LinkedIn content', () => {
    const result = runQualityGate(longContent, 'linkedin', config, []);
    expect(result.pass).toBe(true);
  });

  it('fails content that is too short for LinkedIn', () => {
    const result = runQualityGate('Short post.', 'linkedin', config, []);
    expect(result.pass).toBe(false);
    expect(result.reason).toMatch(/too short/i);
  });

  it('fails X content that exceeds 280 chars', () => {
    const over = 'X'.repeat(300);
    const result = runQualityGate(over, 'x', config, []);
    expect(result.pass).toBe(false);
    expect(result.reason).toMatch(/too long/i);
  });

  it('passes valid X content', () => {
    const xContent = 'Solid take on distributed systems. #systems';
    const result = runQualityGate(xContent, 'x', config, []);
    expect(result.pass).toBe(true);
  });

  it('rejects duplicate content', () => {
    const result = runQualityGate(longContent, 'linkedin', config, [longContent]);
    expect(result.pass).toBe(false);
    expect(result.reason).toMatch(/duplicate/i);
  });

  it('rejects offensive content', () => {
    const offensive = longContent + ' you are an idiot';
    const result = runQualityGate(offensive, 'linkedin', config, []);
    expect(result.pass).toBe(false);
    expect(result.reason).toMatch(/offensive/i);
  });

  it('rejects spam patterns', () => {
    const spam = longContent + ' follow me for follow back!';
    const result = runQualityGate(spam, 'linkedin', config, []);
    expect(result.pass).toBe(false);
    expect(result.reason).toMatch(/spam/i);
  });

  it('rejects too many hashtags on LinkedIn', () => {
    const tooManyTags = longContent + ' #a #b #c #d #e #f';
    const result = runQualityGate(tooManyTags, 'linkedin', config, []);
    expect(result.pass).toBe(false);
    expect(result.reason).toMatch(/hashtag/i);
  });
});
