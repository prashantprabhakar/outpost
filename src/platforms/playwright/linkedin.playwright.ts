import type { Publisher, PublishResult, Draft } from '../../types/domain.js';
import { getBrowserContext } from './browserSession.js';
import { logger } from '../../observability/logger.js';

function randomDelay(min = 50, max = 150): Promise<void> {
  return new Promise((r) => setTimeout(r, Math.floor(Math.random() * (max - min)) + min));
}

export class LinkedInPlaywrightAdapter implements Publisher {
  async publish(draft: Draft): Promise<PublishResult> {
    const content = draft.content;
    try {
      const context = await getBrowserContext('linkedin');
      const page = await context.newPage();

      try {
        await page.goto('https://www.linkedin.com/feed/', { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(2000);

        // URL-based login check — LinkedIn redirects unauthenticated users away from /feed/
        const currentUrl = page.url();
        const isLoggedIn =
          !currentUrl.includes('/login') &&
          !currentUrl.includes('/authwall') &&
          !currentUrl.includes('/checkpoint') &&
          !currentUrl.includes('/challenge');

        if (!isLoggedIn) {
          logger.info('LinkedIn: not logged in, attempting login');
          await this.login(page);
        }

        // Open the post composer. LinkedIn changes class names often so we use
        // role/text selectors (stable) with CSS class fallbacks (legacy).
        const shareBoxTrigger = page
          .getByRole('button', { name: /start a post/i })
          .or(page.locator('div.share-box-feed-entry__top-bar button').first())
          .or(page.locator('[data-placeholder*="post" i]').first());

        await shareBoxTrigger.first().click({ timeout: 15000 });

        // Wait for the composer dialog to be present in the DOM, then scope all
        // further selectors inside it — avoids matching stale page-level elements.
        const dialog = page.getByRole('dialog').first();
        await dialog.waitFor({ state: 'visible', timeout: 15000 });

        // Find the editor inside the dialog
        const editor = dialog
          .locator('.ql-editor[contenteditable="true"]')
          .or(dialog.locator('[contenteditable="true"][role="textbox"]'))
          .or(dialog.locator('[contenteditable="true"]').first());

        await editor.first().waitFor({ state: 'visible', timeout: 10000 });
        await editor.first().click();

        // Type content with occasional human-like pauses
        await page.keyboard.type(content, { delay: 0 });
        for (let i = 0; i < content.length; i++) {
          if (Math.random() < 0.05) await randomDelay(80, 250);
        }

        await page.waitForTimeout(1000);

        // Submit — scoped inside the dialog to avoid matching other "Post" buttons
        const postBtn = dialog
          .getByRole('button', { name: /^post$/i })
          .or(dialog.locator('button.share-actions__primary-action'))
          .or(dialog.locator('button[data-control-name="share.post"]'));

        await postBtn.first().waitFor({ state: 'visible', timeout: 10000 });
        await postBtn.first().click();
        await page.waitForTimeout(3000);

        // Best-effort: grab the post URL from the success notification
        let postUrl: string | undefined;
        try {
          const successLink = await page.$('a[href*="/posts/"]');
          postUrl = successLink ? (await successLink.getAttribute('href')) ?? undefined : undefined;
        } catch {
          // not critical
        }

        logger.info({ postUrl }, 'LinkedIn post published');
        return { success: true, postUrl };
      } finally {
        await page.close();
      }
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      logger.error({ err }, 'LinkedIn publish failed');
      return { success: false, error };
    }
  }

  private async login(page: import('playwright').Page): Promise<void> {
    const email = process.env.LINKEDIN_EMAIL;
    const password = process.env.LINKEDIN_PASSWORD;

    if (!email || !password) {
      throw new Error(
        'LINKEDIN_EMAIL and LINKEDIN_PASSWORD env vars are required for automated login'
      );
    }

    await page.goto('https://www.linkedin.com/login', { waitUntil: 'domcontentloaded' });
    await page.fill('#username', email);
    await page.fill('#password', password);
    await page.click('button[type="submit"]');

    // Wait until we leave the login/challenge page
    await page.waitForURL(
      (url) =>
        !url.href.includes('/login') &&
        !url.href.includes('/checkpoint') &&
        !url.href.includes('/challenge'),
      { timeout: 120_000 },
    );
  }
}
