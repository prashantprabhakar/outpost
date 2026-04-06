import type { Publisher, PublishResult, Draft } from '../../types/domain.js';
import { getBrowserContext } from './browserSession.js';
import { logger } from '../../observability/logger.js';

function randomDelay(min = 50, max = 150): Promise<void> {
  return new Promise((r) => setTimeout(r, Math.floor(Math.random() * (max - min)) + min));
}

export class XPlaywrightAdapter implements Publisher {
  async publish(draft: Draft): Promise<PublishResult> {
    const content = draft.content;
    try {
      const context = await getBrowserContext('x');
      const page = await context.newPage();

      try {
        await page.goto('https://x.com/home', { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(2000);

        // Check if logged in
        const isLoggedIn = await page.$('[data-testid="tweetButton"], [data-testid="SideNav_NewTweet_Button"]');
        if (!isLoggedIn) {
          logger.info('X: not logged in, attempting login');
          await this.login(page);
        }

        // Click compose button
        const composeBtn = await page.waitForSelector(
          '[data-testid="SideNav_NewTweet_Button"], a[href="/compose/post"]',
          { timeout: 10000 }
        );
        await composeBtn.click();
        await page.waitForTimeout(1500);

        // Find the tweet text area
        const tweetBox = await page.waitForSelector(
          '[data-testid="tweetTextarea_0"], .public-DraftEditor-content',
          { timeout: 10000 }
        );

        await tweetBox.click();
        for (const char of content) {
          await tweetBox.type(char, { delay: 0 });
          if (Math.random() < 0.05) await randomDelay(100, 300);
        }

        await page.waitForTimeout(1000);

        // Click Post button
        const postBtn = await page.waitForSelector(
          '[data-testid="tweetButton"]',
          { timeout: 10000 }
        );
        await postBtn.click();
        await page.waitForTimeout(3000);

        // Try to get the tweet URL
        let postUrl: string | undefined;
        try {
          // After posting, we can look for the navigation to the tweet
          await page.waitForTimeout(2000);
          const currentUrl = page.url();
          if (currentUrl.includes('/status/')) {
            postUrl = currentUrl;
          }
        } catch {
          // URL extraction is best-effort
        }

        logger.info({ postUrl }, 'X post published');
        return { success: true, postUrl };
      } finally {
        await page.close();
      }
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      logger.error({ err }, 'X publish failed');
      return { success: false, error };
    }
  }

  private async login(page: import('playwright').Page): Promise<void> {
    const username = process.env.X_USERNAME;
    const password = process.env.X_PASSWORD;

    if (!username || !password) {
      throw new Error('X_USERNAME and X_PASSWORD env vars are required for automated login');
    }

    await page.goto('https://x.com/i/flow/login', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2000);

    // Enter username
    const usernameInput = await page.waitForSelector('input[autocomplete="username"]', {
      timeout: 10000,
    });
    await usernameInput.fill(username);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(2000);

    // Enter password
    const passwordInput = await page.waitForSelector('input[name="password"]', {
      timeout: 10000,
    });
    await passwordInput.fill(password);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(3000);

    // Check for 2FA
    const url = page.url();
    if (url.includes('i/flow/login') || url.includes('challenge')) {
      logger.warn('X: Login challenge detected. Please complete it manually in the browser.');
      await page.waitForNavigation({ timeout: 120000 });
    }
  }
}
