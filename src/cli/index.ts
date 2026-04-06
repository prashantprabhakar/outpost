#!/usr/bin/env node
import 'dotenv/config';
import { program } from 'commander';
import { getDb } from '../storage/db.js';
import { buildRepositories } from '../storage/buildRepositories.js';
import { loadConfig, ensureConfigFile } from '../config/loadConfig.js';
import { createLlmClient } from '../content/llmClient.js';
import { Orchestrator } from '../core/orchestrator.js';
import { logger } from '../observability/logger.js';

function buildContext() {
  const db = getDb();
  const repos = buildRepositories(db);
  const config = loadConfig();
  const llm = createLlmClient(config);
  const orchestrator = new Orchestrator(repos, llm);
  return { db, repos, config, orchestrator };
}

program.name('post-maker').description('AI-powered post maker for LinkedIn and X').version('1.0.0');

// ── init ──────────────────────────────────────────────────────────────────────
program
  .command('init')
  .description('Create initial config and seed sample topics')
  .action(() => {
    ensureConfigFile();
    console.log('✓ config.json ready');

    const { repos } = buildContext();

    const sampleTopics = [
      { title: 'What is an MCP server?', category: 'ai' as const },
      { title: 'What is RAG (Retrieval-Augmented Generation)?', category: 'ai' as const },
      { title: 'What does model fine-tuning mean?', category: 'ai' as const },
      { title: 'Prompt engineering patterns that actually work', category: 'ai' as const },
      { title: 'LLM evaluation basics every engineer should know', category: 'ai' as const },
      { title: 'AI agents vs automation workflows — key differences', category: 'ai' as const },
      { title: 'System design tradeoffs: consistency vs availability', category: 'systems' as const },
      { title: 'Distributed systems reliability patterns', category: 'systems' as const },
      { title: 'How to review code like a senior engineer', category: 'software-engineering' as const },
      { title: 'The real cost of technical debt', category: 'software-engineering' as const },
    ];

    const existing = repos.topics.findAll().map((t) => t.title);
    let added = 0;
    for (const topic of sampleTopics) {
      if (!existing.includes(topic.title)) {
        repos.topics.insert(topic);
        added++;
      }
    }
    console.log(`✓ Added ${added} sample topics (${existing.length} already existed)`);
    console.log('\nReady! Run: npm run cli generate');
  });

// ── add-topic ─────────────────────────────────────────────────────────────────
program
  .command('add-topic <title>')
  .description('Add a new topic')
  .option(
    '-c, --category <category>',
    'Category: ai | software-engineering | career | systems',
    'software-engineering',
  )
  .option('-t, --tags <tags>', 'Comma-separated tags')
  .action((title: string, opts: { category: string; tags?: string }) => {
    const { repos } = buildContext();
    const tags = opts.tags ? opts.tags.split(',').map((t) => t.trim()) : undefined;
    const topic = repos.topics.insert({ title, category: opts.category as never, tags });
    console.log(`✓ Added topic: ${topic.title} (${topic.id})`);
  });

// ── list-topics ───────────────────────────────────────────────────────────────
program
  .command('list-topics')
  .description('List all topics')
  .action(() => {
    const { repos } = buildContext();
    const topics = repos.topics.findAll();
    if (topics.length === 0) {
      console.log('No topics. Run "npm run cli init" or "npm run cli add-topic <title>".');
      return;
    }
    console.log(`\nTopics (${topics.length}):\n`);
    for (const t of topics) {
      console.log(`  [${t.category}] ${t.title}`);
      console.log(`         id: ${t.id}  created: ${t.createdAt.slice(0, 10)}`);
    }
  });

// ── generate ──────────────────────────────────────────────────────────────────
program
  .command('generate')
  .description('Generate draft posts without publishing')
  .action(async () => {
    const { orchestrator } = buildContext();
    console.log('Generating drafts...\n');

    const result = await orchestrator.generateDailyDrafts();

    console.log(`\n✓ Generated ${result.drafts.length} draft(s)`);
    for (const draft of result.drafts) {
      console.log(`\n  [${draft.platform}] [${draft.format}] ${draft.topicTitle}`);
      console.log(`  id: ${draft.id}`);
      console.log(`  ---`);
      console.log(draft.content);
      console.log(`  ---`);
    }

    if (result.rejections.length > 0) {
      console.log(`\n  ${result.rejections.length} rejection(s):`);
      for (const r of result.rejections) {
        console.log(`    - [${r.platform}] ${r.topic.title}: ${r.reason}`);
      }
    }
  });

// ── publish ───────────────────────────────────────────────────────────────────
program
  .command('publish')
  .description('Publish all pending drafts')
  .option('-i, --id <draftId>', 'Publish a specific draft by ID')
  .action(async (opts: { id?: string }) => {
    const { orchestrator, config } = buildContext();

    if (config.publishing.dryRun) {
      console.log('[DRY RUN] dryRun=true in config — no posts will be published.');
      console.log('Set "dryRun": false in publishing config to publish live.\n');
    }

    if (opts.id) {
      const draft = await orchestrator.publishDraft(opts.id);
      if (draft) {
        console.log(`✓ Published draft ${opts.id}`);
      } else {
        console.log(`✗ Failed to publish draft ${opts.id}`);
        process.exit(1);
      }
    } else {
      const published = await orchestrator.publishPendingDrafts();
      console.log(`✓ Published ${published.length} draft(s)`);
    }
  });

// ── run-daily ─────────────────────────────────────────────────────────────────
program
  .command('run-daily')
  .description('Full pipeline: generate + publish')
  .action(async () => {
    const { orchestrator, repos, config } = buildContext();

    console.log('Running daily pipeline...\n');
    const runStart = Date.now();

    let postsAttempted = 0;
    let postsPublished = 0;
    let runError: string | undefined;

    try {
      const generated = await orchestrator.generateDailyDrafts();
      postsAttempted = generated.drafts.length;
      console.log(`Generated ${postsAttempted} draft(s)`);

      if (config.publishing.dryRun) {
        console.log('[DRY RUN] Skipping publish step.');
      } else {
        const published = await orchestrator.publishPendingDrafts();
        postsPublished = published.length;
        console.log(`Published ${postsPublished} post(s)`);
      }
    } catch (err) {
      runError = err instanceof Error ? err.message : String(err);
      logger.error({ err }, 'Daily run failed');
    }

    repos.runs.insert({
      command: 'run-daily',
      status: runError ? 'failed' : 'ok',
      postsAttempted,
      postsPublished,
      error: runError,
    });

    const elapsed = ((Date.now() - runStart) / 1000).toFixed(1);
    console.log(`\nDone in ${elapsed}s`);
  });

// ── report ────────────────────────────────────────────────────────────────────
program
  .command('report')
  .description('Show recent post summary')
  .option('-n, --last <n>', 'Number of records to show', '10')
  .action((opts: { last: string }) => {
    const n = parseInt(opts.last, 10);
    const { repos } = buildContext();

    const drafts = repos.drafts.findAll().slice(0, n);
    const publications = repos.publications.findAll();
    const pubByDraftId = new Map(publications.map((p) => [p.draftId, p]));

    console.log(`\nRecent posts (last ${n}):\n`);
    for (const draft of drafts) {
      const pub = pubByDraftId.get(draft.id);
      const status = pub?.postUrl ? `✓ ${pub.postUrl}` : draft.status;
      console.log(`  [${draft.platform}] [${draft.format}] ${draft.topicTitle}`);
      console.log(`    status: ${status}  created: ${draft.createdAt.slice(0, 10)}`);
    }

    const runs = repos.runs.findRecent(5);
    if (runs.length > 0) {
      console.log('\nRecent runs:\n');
      for (const run of runs) {
        console.log(
          `  ${run.status === 'ok' ? '✓' : '✗'} ${run.command}  published: ${run.postsPublished}  ${run.createdAt.slice(0, 16)}`,
        );
      }
    }
  });

program.parseAsync(process.argv).catch((err) => {
  logger.error(err);
  process.exit(1);
});
