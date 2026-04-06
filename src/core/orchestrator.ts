import type { AppConfig, Draft, GenerationResult, Platform, PostFormat, Repositories } from '../types/domain.js';
import type { LlmClient } from '../content/llmClient.js';
import { buildPrompt } from '../content/promptBuilder.js';
import { loadExamples, pickExamples } from '../content/examplesLoader.js';
import { humanize } from '../content/humanizer.js';
import { validateDraft } from '../content/qualityGate.js';
import { formatForPlatform } from '../platforms/formatter.js';
import { pickTopics } from '../topics/topicSelector.js';
import { createPublisher } from '../platforms/publishers.js';
import { loadConfig } from '../config/loadConfig.js';
import { logger } from '../observability/logger.js';

export class Orchestrator {
  private readonly examples = loadExamples();
  private generating = false;

  constructor(
    private readonly repos: Repositories,
    private readonly llm: LlmClient,
  ) {}

  /** Always fresh — never uses a cached snapshot. */
  private get config(): AppConfig {
    return loadConfig();
  }

  private pickFormat(recentFormats: PostFormat[]): PostFormat {
    const available = this.config.content.postFormats;
    const lastUsed = recentFormats[recentFormats.length - 1];
    const candidates = available.length > 1 ? available.filter((f) => f !== lastUsed) : available;
    return candidates[Math.floor(Math.random() * candidates.length)];
  }

  async generateDailyDrafts(opts?: {
    topicId?: string;
    format?: PostFormat;
    platforms?: Platform[];
  }): Promise<GenerationResult> {
    if (this.generating) {
      throw new Error('Generation already in progress');
    }
    this.generating = true;

    try {
      const allTopics = this.repos.topics.findAll();
      const recentDrafts = this.repos.drafts.findRecent(
        this.config.content.avoidRecentTopicDays * this.config.content.postsPerDay * 2,
      );
      const recentTopicIds = recentDrafts.map((d) => d.topicId);
      const recentFormats = recentDrafts.map((d) => d.format).filter(Boolean);

      let topics = pickTopics(allTopics, recentTopicIds, this.config.content.postsPerDay);

      // Override: specific topic requested
      if (opts?.topicId) {
        const picked = allTopics.find((t) => t.id === opts.topicId);
        if (!picked) throw new Error(`Topic ${opts.topicId} not found`);
        topics = [picked];
      }

      const platforms = (opts?.platforms ?? this.config.publishing.enabledPlatforms) as Platform[];
      const result: GenerationResult = { drafts: [], rejections: [] };

      for (const topic of topics) {
        // Override: specific format requested; otherwise topic preferred or auto-pick
        const format: PostFormat = opts?.format ?? topic.preferredFormat ?? this.pickFormat(recentFormats);
        const examples = pickExamples(this.examples, format);

        let raw: string;
        try {
          const prompt = buildPrompt(topic, format, this.config, examples);
          raw = await this.llm.generate(topic, format, prompt);
        } catch (err) {
          logger.error({ err, topic: topic.title }, 'LLM generation failed');
          for (const platform of this.config.publishing.enabledPlatforms as Platform[]) {
            result.rejections.push({
              topic,
              platform,
              reason: err instanceof Error ? err.message : String(err),
            });
          }
          continue;
        }

        const base = humanize(raw);

        for (const platform of platforms) {
          // Threads don't make sense on LinkedIn — fall back to standard
          const effectiveFormat: PostFormat =
            format === 'thread' && platform === 'linkedin' ? 'standard' : format;

          const content = formatForPlatform(base, platform, effectiveFormat, this.config);
          const validation = validateDraft({
            draft: content,
            platform,
            format: effectiveFormat,
            config: this.config,
            recentDrafts,
          });

          const draft = this.repos.drafts.insert({
            topicId: topic.id,
            topicTitle: topic.title,
            platform,
            format: effectiveFormat,
            content,
            status: validation.pass ? 'generated' : 'rejected',
            reason: validation.pass ? undefined : validation.reason,
          });

          if (validation.pass) {
            result.drafts.push(draft);
            logger.info({ draftId: draft.id, topic: topic.title, platform, format: effectiveFormat }, 'Draft created');
          } else {
            result.rejections.push({ topic, platform, reason: validation.reason });
            logger.warn({ topic: topic.title, platform, reason: validation.reason }, 'Draft rejected');
          }
        }
      }

      return result;
    } finally {
      this.generating = false;
    }
  }

  async regenerateDraft(draftId: string): Promise<Draft | null> {
    const original = this.repos.drafts.findById(draftId);
    if (!original) return null;

    const topic = this.repos.topics.findById(original.topicId);
    if (!topic) return null;

    const examples = pickExamples(this.examples, original.format);
    const prompt = buildPrompt(topic, original.format, this.config, examples);
    const base = humanize(await this.llm.generate(topic, original.format, prompt));
    const content = formatForPlatform(base, original.platform, original.format, this.config);
    const recentDrafts = this.repos.drafts.findRecent(20);

    const validation = validateDraft({
      draft: content,
      platform: original.platform,
      format: original.format,
      config: this.config,
      recentDrafts,
    });

    const newDraft = this.repos.drafts.insert({
      topicId: original.topicId,
      topicTitle: original.topicTitle,
      platform: original.platform,
      format: original.format,
      content,
      status: validation.pass ? 'generated' : 'rejected',
      reason: validation.pass ? undefined : validation.reason,
    });

    logger.info({ draftId: newDraft.id, originalId: draftId }, 'Draft regenerated');
    return newDraft;
  }

  async publishPendingDrafts(): Promise<Draft[]> {
    // With requireApproval: only publish approved; otherwise publish all generated
    const statuses = this.config.publishing.requireApproval
      ? (['approved'] as const)
      : (['generated', 'approved'] as const);

    const pending = statuses.flatMap((s) => this.repos.drafts.findByStatus(s));
    const published: Draft[] = [];

    for (const draft of pending) {
      const result = await this.publishDraft(draft.id);
      if (result) published.push(result);
    }

    return published;
  }

  async publishDraft(draftId: string): Promise<Draft | null> {
    const draft = this.repos.drafts.findById(draftId);
    if (!draft) {
      logger.error({ draftId }, 'Draft not found');
      return null;
    }
    if (draft.status === 'published') {
      logger.warn({ draftId }, 'Draft already published');
      return null;
    }

    if (this.config.publishing.dryRun) {
      logger.info({ draftId, platform: draft.platform }, '[DRY RUN] Would publish draft');
      return draft;
    }

    const publisher = await createPublisher(draft.platform, this.config);
    logger.info({ draftId, platform: draft.platform }, 'Publishing draft');

    try {
      const pubResult = await publisher.publish(draft);

      this.repos.publications.insert({
        draftId: draft.id,
        platform: draft.platform,
        status: pubResult.success ? 'published' : 'failed',
        postUrl: pubResult.postUrl,
        externalId: pubResult.externalId,
        error: pubResult.error,
      });

      if (pubResult.success) {
        this.repos.drafts.updateStatus(draft.id, 'published');
        logger.info({ draftId, postUrl: pubResult.postUrl }, 'Published successfully');
        return { ...draft, status: 'published' };
      } else {
        logger.error({ draftId, error: pubResult.error }, 'Publish failed');
        return null;
      }
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      this.repos.publications.insert({
        draftId: draft.id,
        platform: draft.platform,
        status: 'failed',
        error,
      });
      logger.error({ draftId, err }, 'Publish threw error');
      return null;
    }
  }
}
