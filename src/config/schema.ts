import { z } from 'zod';

const postFormatSchema = z.enum([
  'standard',
  'hot-take',
  'tutorial',
  'common-mistake',
  'question',
  'comparison',
  'thread',
  'explainer',
]);

export const AppConfigSchema = z.object({
  llm: z.object({
    provider: z.enum(['github-copilot', 'openai', 'anthropic', 'ollama', 'gemini', 'mock']),
    model: z.string().min(1),
    apiKey: z.string().optional(),
    ollamaBaseUrl: z.string().optional(),
  }),
  persona: z
    .object({
      name: z.string().optional(),
      bio: z.string().optional(),
      writingStyle: z.string().optional(),
      avoidPhrases: z.array(z.string()).optional(),
    })
    .default({}),
  content: z.object({
    postsPerDay: z.number().int().positive(),
    tone: z.string().min(1),
    language: z.literal('english'),
    hashtagsEnabled: z.boolean(),
    includeCTA: z.boolean(),
    avoidRecentTopicDays: z.number().int().positive(),
    postFormats: z.array(postFormatSchema).min(1),
  }),
  publishing: z.object({
    dryRun: z.boolean(),
    requireApproval: z.boolean(),
    timezone: z.string().min(1),
    enabledPlatforms: z.array(z.enum(['linkedin', 'x'])).min(1),
    xThreadMode: z.boolean(),
    mockPublish: z.boolean(),
  }),
  limits: z.object({
    x: z.object({ min: z.number().int().positive(), max: z.number().int().positive() }),
    linkedin: z.object({ min: z.number().int().positive(), max: z.number().int().positive() }),
  }),
});
