import path from 'node:path';

import { expect, test } from '@playwright/test';

for (const scenario of [
  {
    name: 'a hash that holds only trackers',
    url: 'https://example.com/article#utm_source=google&ysclid=abc',
    count: '2',
    status: '2 tracking parameters removed',
    cleanedUrl: 'https://example.com/article',
  },
  {
    name: 'the tracker from a hash that also holds a page parameter',
    url: 'https://example.com/article#utm_source=google&page=2',
    count: '1',
    status: '1 tracking parameter removed',
    cleanedUrl: 'https://example.com/article#page=2',
  },
]) {
  test(`Apply Cleaned URL removes ${scenario.name}`, async ({ playwright }, testInfo) => {
    // Arrange
    const extensionPath = path.resolve('.output/chrome-mv3');
    const context = await playwright.chromium.launchPersistentContext('', {
      channel: 'chromium',
      headless: true,
      viewport: { width: 480, height: 900 },
      recordVideo: { dir: testInfo.outputPath('videos'), size: { width: 480, height: 900 } },
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`,
      ],
    });

    try {
      const serviceWorker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
      const extensionId = new URL(serviceWorker.url()).host;
      await context.route('https://example.com/**', async route => route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><title>Article</title><h1>Article</h1>',
      }));
      const page = await context.newPage();
      await page.goto(scenario.url);
      const popup = await context.newPage();
      // Keep the article tab active so the popup analyzes it
      await page.bringToFront();
      await popup.goto(`chrome-extension://${extensionId}/popup.html`);
      await expect(popup.locator('#removed-count')).toHaveText(scenario.status);
      await expect(popup.locator('#cleaned-url')).toHaveText(scenario.cleanedUrl);
      await expect.poll(async () => serviceWorker.evaluate(async () => {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        return chrome.action.getBadgeText({ tabId: tab.id });
      })).toBe(scenario.count);
      await popup.getByText('View removed parameters', { exact: true }).click();
      await expect(popup.locator('#removed-params-list')).toContainText('utm_source');
      await popup.screenshot({ path: testInfo.outputPath('before-apply.png'), fullPage: true });

      // Act
      await popup.getByRole('button', { name: 'Apply Cleaned URL', exact: true }).click();

      // Assert
      await expect(page).toHaveURL(scenario.cleanedUrl);
      await expect.poll(async () => serviceWorker.evaluate(async () => {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        return chrome.action.getBadgeText({ tabId: tab.id });
      })).toBe('');
    } finally {
      // Finalize videos and release the isolated browser profile even after a failure
      await context.close();
    }
  });
}
