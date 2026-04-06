import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { AppConfigSchema } from './schema.js';
import type { AppConfig } from '../types/domain.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

export function getProjectRoot(): string {
  return resolve(__dirname, '../../');
}

export function getConfigPath(): string {
  return resolve(getProjectRoot(), 'config.json');
}

export const DEFAULT_CONFIG: AppConfig = {
  llm: {
    provider: 'github-copilot',
    model: 'gpt-4o',
  },
  persona: {
    name: '',
    bio: '',
    writingStyle: '',
    avoidPhrases: ['game-changer', 'revolutionary', 'leverage', 'utilize', 'synergy', 'seamless'],
  },
  content: {
    postsPerDay: 1,
    tone: 'clear, practical, senior-engineer, human',
    language: 'english',
    hashtagsEnabled: true,
    includeCTA: true,
    avoidRecentTopicDays: 7,
    postFormats: ['standard', 'hot-take', 'tutorial', 'common-mistake', 'comparison', 'explainer'],
  },
  publishing: {
    dryRun: true,
    requireApproval: false,
    timezone: 'Asia/Kolkata',
    enabledPlatforms: ['linkedin', 'x'],
    xThreadMode: false,
    mockPublish: true,
  },
  limits: {
    x: { min: 120, max: 260 },
    linkedin: { min: 300, max: 1200 },
  },
};

export function ensureConfigFile(): AppConfig {
  const configPath = getConfigPath();
  if (!existsSync(configPath)) {
    mkdirSync(dirname(configPath), { recursive: true });
    writeFileSync(configPath, JSON.stringify(DEFAULT_CONFIG, null, 2), 'utf-8');
  }
  return loadConfig();
}

export function loadConfig(configPath?: string): AppConfig {
  const path = configPath ?? getConfigPath();
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(readFileSync(path, 'utf-8')) as Record<string, unknown>;
  } catch {
    throw new Error(`Failed to read config at ${path}. Run "npm run cli init" to create it.`);
  }

  // Deep-merge with defaults so new fields are auto-populated on existing configs
  const merged = {
    ...DEFAULT_CONFIG,
    ...(raw as Partial<AppConfig>),
    llm: { ...DEFAULT_CONFIG.llm, ...((raw.llm as object) ?? {}) },
    persona: { ...DEFAULT_CONFIG.persona, ...((raw.persona as object) ?? {}) },
    content: { ...DEFAULT_CONFIG.content, ...((raw.content as object) ?? {}) },
    publishing: { ...DEFAULT_CONFIG.publishing, ...((raw.publishing as object) ?? {}) },
    limits: { ...DEFAULT_CONFIG.limits, ...((raw.limits as object) ?? {}) },
  };

  const result = AppConfigSchema.safeParse(merged);
  if (!result.success) {
    throw new Error(`Invalid config: ${result.error.message}`);
  }

  return result.data as AppConfig;
}
