import path from 'node:path';

import { expect, test } from '@playwright/test';

test('Markdown link button copies a GitHub pull request without author, number, and repository', async ({ playwright }, testInfo) => {
  // Arrange
  const extensionPath = path.resolve('.output/chrome-mv3');
  const context = await playwright.chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    viewport: { width: 480, height: 700 },
    recordVideo: { dir: testInfo.outputPath('videos'), size: { width: 480, height: 700 } },
    args: [
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`,
    ],
  });

  try {
    const serviceWorker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
    const extensionId = new URL(serviceWorker.url()).host;
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    // Serve the real GitHub title without a network request
    await context.route('https://github.com/**', async route => route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: '<!doctype html><title>chore: upgrade dependencies to latest by ryota-murakami · Pull Request #47 · ryota-murakami/coffee-timer</title>',
    }));
    const page = await context.newPage();
    await page.goto('https://github.com/ryota-murakami/coffee-timer/pull/47');
    const popup = await context.newPage();
    // Keep the pull request tab active so the popup reads its title
    await page.bringToFront();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    await expect(popup.locator('#no-changes-state')).toBeVisible();

    // Act
    await popup.bringToFront();
    await popup.locator('#copy-markdown-link').click();

    // Assert
    await expect(popup.getByText('Markdown link copied!', { exact: true })).toBeVisible();
    await popup.screenshot({ path: testInfo.outputPath('markdown-link-copied.png') });
    expect(await popup.evaluate(async () => navigator.clipboard.readText())).toBe(
      '[chore: upgrade dependencies to latest](https://github.com/ryota-murakami/coffee-timer/pull/47)',
    );
  } finally {
    // Release the isolated browser profile even after a failure
    await context.close();
  }
});
