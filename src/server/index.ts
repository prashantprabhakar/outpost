import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { getDb } from '../storage/db.js';
import { buildRepositories } from '../storage/buildRepositories.js';
import { createFeedbackRepository } from '../storage/repositories/feedbackRepository.js';
import { loadConfig, getConfigPath, getProjectRoot } from '../config/loadConfig.js';
import { writeFileSync, readFileSync, existsSync } from 'fs';
import { createLlmClient } from '../content/llmClient.js';
import { Orchestrator } from '../core/orchestrator.js';
import { logger } from '../observability/logger.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

export function createApp() {
  const app = express();
  app.use(express.json());

  const db = getDb();
  const repos = buildRepositories(db);
  const feedbackRepo = createFeedbackRepository(db);
  const config = loadConfig(); // used only for LLM client init and static reads
  const llm = createLlmClient(config);
  const orchestrator = new Orchestrator(repos, llm);

  // ── Health ────────────────────────────────────────────────────────────────
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // ── Posts ─────────────────────────────────────────────────────────────────
  app.get('/api/posts', (_req, res) => {
    const drafts = repos.drafts.findAll();
    const publications = repos.publications.findAll();
    const topics = repos.topics.findAll();

    const pubByDraftId = new Map(publications.map((p) => [p.draftId, p]));
    const topicById = new Map(topics.map((t) => [t.id, t]));

    const posts = drafts.map((draft) => ({
      draft,
      publication: pubByDraftId.get(draft.id),
      topic: topicById.get(draft.topicId),
    }));

    const summary = {
      total: posts.length,
      generated: posts.filter((p) => p.draft.status === 'generated').length,
      approved: posts.filter((p) => p.draft.status === 'approved').length,
      published: posts.filter((p) => p.draft.status === 'published').length,
      rejected: posts.filter((p) => p.draft.status === 'rejected').length,
    };

    res.json({ posts, summary });
  });

  app.post('/api/posts/:id/publish', async (req: Request, res: Response) => {
    const { id } = req.params;
    const draft = repos.drafts.findById(id);

    if (!draft) {
      res.status(404).json({ error: 'Draft not found' });
      return;
    }
    if (draft.status === 'published') {
      res.status(409).json({ error: 'Draft already published' });
      return;
    }

    const freshConfig = loadConfig();
    const { dryRun, mockPublish } = freshConfig.publishing;
    const mode: 'dry-run' | 'mock' | 'real' = dryRun ? 'dry-run' : mockPublish ? 'mock' : 'real';

    // Pre-flight: warn early if session is missing for real publish
    if (mode === 'real') {
      try {
        const { checkSessionExists } = await import('../platforms/playwright/browserSession.js');
        if (!checkSessionExists(draft.platform as 'linkedin' | 'x')) {
          res.status(400).json({
            error: `No saved session for ${draft.platform}. Go to Settings → Platform Sessions and connect first.`,
          });
          return;
        }
      } catch {
        // If playwright isn't available, let the publish attempt surface the error naturally
      }
    }

    try {
      const result = await orchestrator.publishDraft(id);
      if (result) {
        const publication = repos.publications.findByDraftId(id);
        res.json({ draft: result, publication, mode });
      } else {
        res.status(500).json({ error: 'Publish failed — check server logs for details' });
      }
    } catch (err) {
      logger.error({ err }, 'Publish endpoint error');
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/posts/:id/approve', (req: Request, res: Response) => {
    const { id } = req.params;
    const draft = repos.drafts.findById(id);

    if (!draft) {
      res.status(404).json({ error: 'Draft not found' });
      return;
    }
    if (draft.status !== 'generated') {
      res.status(409).json({ error: `Cannot approve a draft with status "${draft.status}"` });
      return;
    }

    repos.drafts.updateStatus(id, 'approved');
    res.json({ draft: { ...draft, status: 'approved' } });
  });

  app.post('/api/posts/:id/reject', (req: Request, res: Response) => {
    const { id } = req.params;
    const { reason } = req.body as { reason?: string };
    const draft = repos.drafts.findById(id);

    if (!draft) {
      res.status(404).json({ error: 'Draft not found' });
      return;
    }
    if (draft.status === 'published') {
      res.status(409).json({ error: 'Cannot reject an already published draft' });
      return;
    }

    repos.drafts.updateStatus(id, 'rejected', reason ?? 'Manually rejected');
    res.json({ draft: { ...draft, status: 'rejected', reason: reason ?? 'Manually rejected' } });
  });

  app.patch('/api/posts/:id/content', (req: Request, res: Response) => {
    const { id } = req.params;
    const { content } = req.body as { content?: string };

    if (!content || typeof content !== 'string' || !content.trim()) {
      res.status(400).json({ error: 'content is required' });
      return;
    }

    const draft = repos.drafts.findById(id);
    if (!draft) {
      res.status(404).json({ error: 'Draft not found' });
      return;
    }
    if (draft.status === 'published') {
      res.status(409).json({ error: 'Cannot edit a published draft' });
      return;
    }

    repos.drafts.updateContent(id, content.trim());
    res.json({ draft: { ...draft, content: content.trim() } });
  });

  app.post('/api/posts/:id/regenerate', async (req: Request, res: Response) => {
    const { id } = req.params;

    try {
      const newDraft = await orchestrator.regenerateDraft(id);
      if (!newDraft) {
        res.status(404).json({ error: 'Draft or its topic not found' });
        return;
      }
      res.json({ draft: newDraft });
    } catch (err) {
      logger.error({ err }, 'Regenerate endpoint error');
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // ── Generate ──────────────────────────────────────────────────────────────
  app.post('/api/generate', async (req, res) => {
    const { topicId, format, platforms } = req.body as {
      topicId?: string;
      format?: string;
      platforms?: string[];
    };

    try {
      const result = await orchestrator.generateDailyDrafts({
        topicId: topicId || undefined,
        format: format as never || undefined,
        platforms: platforms?.length ? platforms as never : undefined,
      });
      res.json(result);
    } catch (err) {
      logger.error({ err }, 'Generate endpoint error');
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // ── Topics ────────────────────────────────────────────────────────────────
  app.get('/api/topics', (_req, res) => {
    res.json({ topics: repos.topics.findAll() });
  });

  app.post('/api/topics', (req, res) => {
    const { title, category, tags } = req.body as {
      title?: string;
      category?: string;
      tags?: string[];
    };

    if (!title || typeof title !== 'string' || !title.trim()) {
      res.status(400).json({ error: 'title is required' });
      return;
    }
    const validCategories = ['ai', 'software-engineering', 'career', 'systems'];
    const cat = category ?? 'software-engineering';
    if (!validCategories.includes(cat)) {
      res.status(400).json({ error: `category must be one of: ${validCategories.join(', ')}` });
      return;
    }

    const topic = repos.topics.insert({ title: title.trim(), category: cat as never, tags });
    res.status(201).json({ topic });
  });

  app.delete('/api/topics/:id', (req, res) => {
    const deleted = repos.topics.deleteById(req.params.id);
    if (deleted) {
      res.json({ success: true });
    } else {
      res.status(404).json({ error: 'Topic not found' });
    }
  });

  // ── Feedback ──────────────────────────────────────────────────────────────
  app.get('/api/feedback', (_req, res) => {
    res.json({ feedback: feedbackRepo.findAll() });
  });

  app.post('/api/feedback', (req, res) => {
    const { draftId, platform, comment, rating } = req.body as {
      draftId?: string;
      platform?: string;
      comment?: string;
      rating?: number;
    };

    if (!draftId || !platform || !comment) {
      res.status(400).json({ error: 'draftId, platform, and comment are required' });
      return;
    }

    const draft = repos.drafts.findById(draftId);
    if (!draft) {
      res.status(404).json({ error: 'Draft not found' });
      return;
    }

    const fb = feedbackRepo.insert({ draftId, platform: platform as never, comment, rating });
    res.status(201).json({ feedback: fb });
  });

  // ── Config ────────────────────────────────────────────────────────────────
  app.get('/api/config', (_req, res) => {
    const live = loadConfig();
    const { llm, ...rest } = live;
    const { apiKey: _key, ...safeLlm } = llm;
    res.json({ config: { ...rest, llm: safeLlm } });
  });

  app.put('/api/config', (req, res) => {
    try {
      const configPath = getConfigPath();
      const current = JSON.parse(readFileSync(configPath, 'utf-8')) as Record<string, unknown>;
      const patch = req.body as Record<string, unknown>;

      // Deep-merge only the editable top-level sections; never overwrite llm.apiKey via UI
      const updated = {
        ...current,
        ...(patch.persona !== undefined ? { persona: patch.persona } : {}),
        ...(patch.content !== undefined ? { content: patch.content } : {}),
        ...(patch.publishing !== undefined ? { publishing: patch.publishing } : {}),
        ...(patch.llm !== undefined
          ? {
              llm: {
                ...(current.llm as object),
                ...(patch.llm as object),
                // preserve existing apiKey if not explicitly sent
                apiKey: (patch.llm as Record<string, unknown>).apiKey
                  ?? (current.llm as Record<string, unknown>).apiKey,
              },
            }
          : {}),
      };

      writeFileSync(configPath, JSON.stringify(updated, null, 2), 'utf-8');
      res.json({ ok: true });
    } catch (err) {
      logger.error({ err }, 'Config write error');
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // ── Sessions ─────────────────────────────────────────────────────────────
  app.get('/api/sessions', (_req, res) => {
    import('../platforms/playwright/browserSession.js').then(({ checkSessionExists }) => {
      res.json({
        linkedin: { connected: checkSessionExists('linkedin') },
        x: { connected: checkSessionExists('x') },
      });
    }).catch((err) => {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    });
  });

  app.post('/api/sessions/:platform/connect', async (req, res) => {
    const { platform } = req.params;
    if (platform !== 'linkedin' && platform !== 'x') {
      res.status(400).json({ error: 'Platform must be linkedin or x' });
      return;
    }
    try {
      const { connectSession } = await import('../platforms/playwright/browserSession.js');
      // Long-running — browser stays open until user finishes login (up to 3 min)
      const result = await connectSession(platform, 180_000);
      if (result.success) {
        res.json({ connected: true });
      } else {
        res.status(500).json({ error: result.error ?? 'Login failed' });
      }
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.delete('/api/sessions/:platform', (_req, res) => {
    const { platform } = _req.params;
    if (platform !== 'linkedin' && platform !== 'x') {
      res.status(400).json({ error: 'Platform must be linkedin or x' });
      return;
    }
    import('../platforms/playwright/browserSession.js').then(({ clearSession }) => {
      clearSession(platform as 'linkedin' | 'x');
      res.json({ success: true });
    }).catch((err) => {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    });
  });

  // ── Examples ──────────────────────────────────────────────────────────────
  function getExamplesPath() {
    return resolve(getProjectRoot(), 'examples.json');
  }

  function readExamples(): unknown[] {
    const p = getExamplesPath();
    if (!existsSync(p)) return [];
    try { return JSON.parse(readFileSync(p, 'utf-8')) as unknown[]; } catch { return []; }
  }

  function writeExamples(examples: unknown[]) {
    writeFileSync(getExamplesPath(), JSON.stringify(examples, null, 2), 'utf-8');
  }

  app.get('/api/examples', (_req, res) => {
    res.json({ examples: readExamples() });
  });

  app.post('/api/examples', (req, res) => {
    const { format, platform, text } = req.body as {
      format?: string; platform?: string; text?: string;
    };
    if (!format || !text?.trim()) {
      res.status(400).json({ error: 'format and text are required' });
      return;
    }
    const examples = readExamples();
    const entry = { format, ...(platform ? { platform } : {}), text: text.trim() };
    examples.push(entry);
    writeExamples(examples);
    res.status(201).json({ example: entry, index: examples.length - 1 });
  });

  app.delete('/api/examples/:index', (req, res) => {
    const idx = parseInt(req.params.index, 10);
    const examples = readExamples();
    if (isNaN(idx) || idx < 0 || idx >= examples.length) {
      res.status(404).json({ error: 'Example not found' });
      return;
    }
    examples.splice(idx, 1);
    writeExamples(examples);
    res.json({ success: true });
  });

  // ── Serve React dashboard in production ───────────────────────────────────
  if (process.env.NODE_ENV === 'production') {
    const webDist = resolve(__dirname, '../../web/dist');
    app.use(express.static(webDist));
    app.get('*', (req, res) => {
      if (!req.path.startsWith('/api')) {
        res.sendFile(resolve(webDist, 'index.html'));
      }
    });
  }

  // ── Error handler ─────────────────────────────────────────────────────────
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    logger.error(err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}

const port = parseInt(process.env.PORT ?? '8787', 10);
const app = createApp();
app.listen(port, () => {
  logger.info({ port }, `Post Maker API server running`);
});
