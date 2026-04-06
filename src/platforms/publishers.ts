import type { Publisher, PublishResult, Platform, AppConfig, Draft } from '../types/domain.js';
import { logger } from '../observability/logger.js';

class MockPublisher implements Publisher {
  async publish(draft: Draft): Promise<PublishResult> {
    logger.info({ platform: draft.platform, contentLength: draft.content.length }, '[MOCK] Publishing post');
    return {
      success: true,
      postUrl: `https://mock.example.com/posts/${Date.now()}`,
      externalId: `mock_${Date.now()}`,
    };
  }
}

export async function createPublisher(platform: Platform, config: AppConfig): Promise<Publisher> {
  if (config.publishing.mockPublish) {
    return new MockPublisher();
  }

  if (platform === 'linkedin') {
    const { LinkedInPlaywrightAdapter } = await import('./playwright/linkedin.playwright.js');
    return new LinkedInPlaywrightAdapter();
  } else {
    const { XPlaywrightAdapter } = await import('./playwright/x.playwright.js');
    return new XPlaywrightAdapter();
  }
}
