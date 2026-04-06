import Anthropic from '@anthropic-ai/sdk';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { logger } from '../observability/logger.js';
import type { AppConfig, PostFormat, Topic } from '../types/domain.js';

export interface LlmClient {
  generate(topic: Topic, format: PostFormat, prompt: string): Promise<string>;
}

// ---------------------------------------------------------------------------
// Template fallback (no API needed)
// ---------------------------------------------------------------------------

class TemplateFallbackClient implements LlmClient {
  constructor(private readonly config: AppConfig) {}

  async generate(topic: Topic, format: PostFormat, _prompt: string): Promise<string> {
    logger.warn('No LLM credentials configured — using template fallback');
    const title = topic.title.replace(/\?+$/, '').trim();

    switch (format) {
      case 'hot-take':
        return `Unpopular opinion: most teams adopt ${title} before they understand what problem it solves.\n\nThe result? More complexity, same outcomes. Start with the boring baseline first. Agree?`;

      case 'tutorial':
        return `If you've never set up ${title} properly, here's the quick version:\n\n1. Define your inputs and expected outputs first\n2. Build the simplest version that works on real data\n3. Measure before optimizing — pick one metric\n\nTry it — takes 5 minutes and saves hours of rework later.`;

      case 'common-mistake':
        return `I see this mistake every week with ${title}:\n\nTeams skip the baseline. They jump to the complex solution without knowing if a simple one would have worked.\n\nThe fix: spend one day on the naive approach first. You will either ship it or get the data to justify the complex one.\n\nHow do you handle this in your codebase?`;

      case 'question':
        return `Working with ${title} in production changes how you think about the problem.\n\nWhat is the one thing you wish someone had told you before you started?`;

      case 'comparison':
        return `${title}: build vs buy — the real tradeoffs:\n\n• Build: full control, full maintenance burden\n• Buy: faster start, harder to customize at the edges\n• Both: you still own the integration\n\nUse build when your constraints are unique. Use buy when the problem is generic.\n\nWhich do you default to?`;

      case 'thread':
        return [
          `${title} is one of those topics where the gap between "I understand it" and "I can use it in production" is huge.`,
          '---',
          `Most engineers learn the happy path. Real usage is 80% edge cases — auth failures, partial data, retries, timeouts.`,
          '---',
          `The mistake: treating it like a library call. The mindset: treat it like a distributed system boundary.`,
          '---',
          `One practical step: write down the three ways it can fail before you write the happy path. Forces you to design for reality.`,
          '---',
          `Actionable takeaway: before shipping anything using ${title}, write a failure mode doc. One page. Ship that first.\n\nWhat failure mode caught you off guard?`,
        ].join('\n');

      case 'explainer':
        return [
          `You have a real problem. ${title} is the answer — but most explanations skip the part that actually matters.`,
          '',
          `Here is the core idea: ${title} solves a specific class of problem by making one key tradeoff. The tradeoff is usually not what the marketing says.`,
          '',
          `The detail most people miss: the mechanism only works well within certain constraints. Push outside them and you get the failure mode nobody documented.`,
          '',
          `In production, this matters when your data volume, latency budget, or consistency requirements hit the edge of those constraints.`,
          this.config.content.includeCTA ? `\nWhere have you seen ${title} break down in ways the docs didn't warn you about?` : '',
        ]
          .filter(Boolean)
          .join('\n');

      default: // standard
        return [
          `${title} is often misunderstood in real projects.`,
          '',
          `A practical view: the core problem it solves is not the one most teams think it solves. Read the tradeoffs before the features.`,
          '',
          `Example: start with one narrow workflow, test with real user data, and expand only when reliability is stable.`,
          '',
          `Actionable takeaway: document interfaces and failure modes before adding more complexity.`,
          this.config.content.includeCTA ? 'What would you add from your own production experience?' : '',
        ]
          .filter(Boolean)
          .join('\n');
    }
  }
}

// ---------------------------------------------------------------------------
// GitHub Models (OpenAI-compatible)
// ---------------------------------------------------------------------------

class GitHubModelsClient implements LlmClient {
  private readonly endpoint = 'https://models.inference.ai.azure.com/chat/completions';

  constructor(private readonly config: AppConfig) {}

  async generate(_topic: Topic, _format: PostFormat, prompt: string): Promise<string> {
    const apiKey =
      this.config.llm.apiKey ??
      process.env.GITHUB_MODELS_TOKEN ??
      process.env.GITHUB_TOKEN;

    if (!apiKey) {
      throw new Error(
        'Missing GitHub Models token. Set llm.apiKey in config or GITHUB_MODELS_TOKEN env var.',
      );
    }

    const res = await fetch(this.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: this.config.llm.model,
        messages: [
          {
            role: 'system',
            content:
              'You are writing social posts as a Senior Software Engineer. Practical, human, concise, credible. Output only the final post text.',
          },
          { role: 'user', content: prompt },
        ],
        temperature: 0.85,
        max_tokens: 600,
      }),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`GitHub Models error ${res.status}: ${text}`);
    }

    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const content = data.choices?.[0]?.message?.content?.trim();
    if (!content) throw new Error('GitHub Models response did not include content.');
    return content;
  }
}

// ---------------------------------------------------------------------------
// Anthropic (Claude)
// ---------------------------------------------------------------------------

class AnthropicClient implements LlmClient {
  private readonly client: Anthropic;

  constructor(private readonly config: AppConfig) {
    this.client = new Anthropic({ apiKey: config.llm.apiKey ?? process.env.ANTHROPIC_API_KEY });
  }

  async generate(_topic: Topic, _format: PostFormat, prompt: string): Promise<string> {
    const message = await this.client.messages.create({
      model: this.config.llm.model,
      max_tokens: 600,
      system:
        'You are writing social posts as a Senior Software Engineer. Practical, human, concise, credible. Output only the final post text — no labels, no meta-commentary.',
      messages: [{ role: 'user', content: prompt }],
    });

    const block = message.content[0];
    if (block.type !== 'text' || !block.text.trim()) {
      throw new Error('Anthropic response did not include text content.');
    }
    return block.text.trim();
  }
}

// ---------------------------------------------------------------------------
// OpenAI
// ---------------------------------------------------------------------------

class OpenAIClient implements LlmClient {
  private readonly endpoint = 'https://api.openai.com/v1/chat/completions';

  constructor(private readonly config: AppConfig) {}

  async generate(_topic: Topic, _format: PostFormat, prompt: string): Promise<string> {
    const apiKey = this.config.llm.apiKey ?? process.env.OPENAI_API_KEY;
    if (!apiKey) {
      throw new Error('Missing OpenAI API key. Set llm.apiKey in config or OPENAI_API_KEY env var.');
    }

    const res = await fetch(this.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: this.config.llm.model,
        messages: [
          {
            role: 'system',
            content:
              'You are writing social posts as a Senior Software Engineer. Practical, human, concise, credible. Output only the final post text.',
          },
          { role: 'user', content: prompt },
        ],
        temperature: 0.85,
        max_tokens: 600,
      }),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`OpenAI error ${res.status}: ${text}`);
    }

    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const content = data.choices?.[0]?.message?.content?.trim();
    if (!content) throw new Error('OpenAI response did not include content.');
    return content;
  }
}

// ---------------------------------------------------------------------------
// Ollama (local models)
// ---------------------------------------------------------------------------

class OllamaClient implements LlmClient {
  constructor(private readonly config: AppConfig) {}

  async generate(_topic: Topic, _format: PostFormat, prompt: string): Promise<string> {
    const baseUrl = this.config.llm.ollamaBaseUrl ?? 'http://localhost:11434';

    const res = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: this.config.llm.model,
        stream: false,
        messages: [
          {
            role: 'system',
            content:
              'You are writing social posts as a Senior Software Engineer. Practical, human, concise, credible. Output only the final post text.',
          },
          { role: 'user', content: prompt },
        ],
        options: { temperature: 0.85 },
      }),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Ollama error ${res.status}: ${text}`);
    }

    const data = (await res.json()) as { message?: { content?: string } };
    const content = data.message?.content?.trim();
    if (!content) throw new Error('Ollama response did not include content.');
    return content;
  }
}

// ---------------------------------------------------------------------------
// Google Gemini
// ---------------------------------------------------------------------------

class GeminiClient implements LlmClient {
  constructor(private readonly config: AppConfig) {}

  async generate(_topic: Topic, _format: PostFormat, prompt: string): Promise<string> {
    const apiKey = this.config.llm.apiKey ?? process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error('Missing Gemini API key. Set llm.apiKey in config or GEMINI_API_KEY env var.');
    }

    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({
      model: this.config.llm.model,
      systemInstruction:
        'You are writing social posts as a Senior Software Engineer. Practical, human, concise, credible. Output only the final post text — no labels, no meta-commentary.',
    });

    const result = await model.generateContent({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.85, maxOutputTokens: 600 },
    });

    const text = result.response.text().trim();
    if (!text) throw new Error('Gemini response did not include text content.');
    return text;
  }
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

export function createLlmClient(config: AppConfig): LlmClient {
  const fallback = new TemplateFallbackClient(config);

  const withFallback = (primary: LlmClient): LlmClient => ({
    async generate(topic, format, prompt) {
      try {
        return await primary.generate(topic, format, prompt);
      } catch (err) {
        logger.warn(
          { provider: config.llm.provider, err: (err as Error).message },
          'LLM failed — using template fallback',
        );
        return fallback.generate(topic, format, prompt);
      }
    },
  });

  switch (config.llm.provider) {
    case 'github-copilot':
      return withFallback(new GitHubModelsClient(config));
    case 'anthropic':
      return withFallback(new AnthropicClient(config));
    case 'openai':
      return withFallback(new OpenAIClient(config));
    case 'ollama':
      return withFallback(new OllamaClient(config));
    case 'gemini':
      return withFallback(new GeminiClient(config));
    case 'mock':
      return fallback;
    default:
      return withFallback(new GitHubModelsClient(config));
  }
}
