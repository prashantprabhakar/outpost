import { chromium, type BrowserContext } from 'playwright';
import { resolve } from 'path';
import { mkdirSync, existsSync, rmSync, writeFileSync } from 'fs';
import type { Platform } from '../../types/domain.js';
import { getProjectRoot } from '../../config/loadConfig.js';
import { logger } from '../../observability/logger.js';

function getSessionDir(platform: Platform): string {
  const dir = resolve(getProjectRoot(), 'data/sessions', platform);
  mkdirSync(dir, { recursive: true });
  return dir;
}

function getMarkerPath(platform: Platform): string {
  return resolve(getProjectRoot(), 'data/sessions', platform, '.connected');
}

/** Returns true if the platform has a confirmed saved login session. */
export function checkSessionExists(platform: Platform): boolean {
  if (existsSync(getMarkerPath(platform))) return true;
  // Fallback: detect an existing Chromium profile written by a prior connectSession run
  // that predates the marker file mechanism.
  const defaultProfile = resolve(getSessionDir(platform), 'Default');
  if (existsSync(defaultProfile)) {
    // Back-fill the marker so subsequent checks are instant.
    writeFileSync(getMarkerPath(platform), new Date().toISOString(), 'utf-8');
    return true;
  }
  return false;
}

/** Deletes the saved session and marker for a platform. */
export function clearSession(platform: Platform): void {
  const dir = resolve(getProjectRoot(), 'data/sessions', platform);
  if (existsSync(dir)) {
    rmSync(dir, { recursive: true, force: true });
    logger.info({ platform }, 'Session cleared');
  }
  contexts.delete(platform);
}

const contexts = new Map<Platform, BrowserContext>();

export async function getBrowserContext(platform: Platform): Promise<BrowserContext> {
  if (contexts.has(platform)) {
    return contexts.get(platform)!;
  }

  const userDataDir = getSessionDir(platform);
  logger.info({ platform, userDataDir }, 'Launching browser context');

  const context = await chromium.launchPersistentContext(userDataDir, {
    headless: false,
    viewport: { width: 1280, height: 800 },
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
    locale: 'en-US',
  });

  contexts.set(platform, context);
  return context;
}

/**
 * Opens a visible browser for the platform, waits for the user to log in,
 * then writes a marker file and closes the browser.
 */
export async function connectSession(
  platform: Platform,
  timeoutMs = 180_000,
): Promise<{ success: boolean; error?: string }> {
  // Close any cached context so we start fresh
  if (contexts.has(platform)) {
    await contexts.get(platform)!.close().catch(() => {});
    contexts.delete(platform);
  }

  const userDataDir = getSessionDir(platform);
  let context: BrowserContext | undefined;

  try {
    context = await chromium.launchPersistentContext(userDataDir, {
      headless: false,
      viewport: { width: 1280, height: 800 },
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
      locale: 'en-US',
    });

    const page = await context.newPage();

    if (platform === 'linkedin') {
      await connectLinkedIn(page, timeoutMs);
    } else {
      await connectX(page, timeoutMs);
    }

    await page.close();

    // Write the marker — this is what checkSessionExists looks for
    writeFileSync(getMarkerPath(platform), new Date().toISOString(), 'utf-8');
    logger.info({ platform }, 'Session marker written');

    return { success: true };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    logger.error({ platform, err }, 'Session connect failed');
    return { success: false, error };
  } finally {
    if (context) {
      await context.close().catch(() => {});
    }
  }
}

async function connectLinkedIn(page: import('playwright').Page, timeoutMs: number): Promise<void> {
  const email = process.env.LINKEDIN_EMAIL;
  const password = process.env.LINKEDIN_PASSWORD;

  await page.goto('https://www.linkedin.com/login', { waitUntil: 'domcontentloaded' });

  if (email && password) {
    await page.fill('#username', email);
    await page.fill('#password', password);
    await page.click('button[type="submit"]');
    logger.info('LinkedIn: credentials submitted, waiting for login completion');
  } else {
    logger.info('LinkedIn: no credentials in .env — waiting for manual login in browser');
  }

  // Wait until the URL leaves the login/checkpoint pages — works regardless of LinkedIn UI changes
  await page.waitForURL(
    (url) =>
      !url.href.includes('/login') &&
      !url.href.includes('/checkpoint') &&
      !url.href.includes('/challenge') &&
      !url.href.includes('/authwall'),
    { timeout: timeoutMs },
  );

  logger.info('LinkedIn: login confirmed');
}

async function connectX(page: import('playwright').Page, timeoutMs: number): Promise<void> {
  const username = process.env.X_USERNAME;
  const password = process.env.X_PASSWORD;

  await page.goto('https://x.com/i/flow/login', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2000);

  if (username && password) {
    const usernameInput = await page.waitForSelector('input[autocomplete="username"]', {
      timeout: 15000,
    });
    await usernameInput.fill(username);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(2000);

    const passwordInput = await page.waitForSelector('input[name="password"]', { timeout: 10000 });
    await passwordInput.fill(password);
    await page.keyboard.press('Enter');
    logger.info('X: credentials submitted, waiting for login completion');
  } else {
    logger.info('X: no credentials in .env — waiting for manual login in browser');
  }

  // Wait until the URL leaves the login flow
  await page.waitForURL(
    (url) =>
      !url.href.includes('/i/flow/login') &&
      !url.href.includes('/login') &&
      !url.href.includes('/challenge'),
    { timeout: timeoutMs },
  );

  logger.info('X: login confirmed');
}

export async function closeAllContexts(): Promise<void> {
  for (const [platform, context] of contexts) {
    logger.info({ platform }, 'Closing browser context');
    await context.close();
  }
  contexts.clear();
}
