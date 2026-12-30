/* global chrome */
import path from 'node:path';

import { expect, test } from '@playwright/test';

for (const menuItem of [
  { id: 'clean-link-url', title: 'Clean this link' },
  { id: 'clean-current-url', title: 'Open with cleaned URL' },
]) {
  test(`"${menuItem.title}" shows a brief 0 badge when the URL has no tracking parameters`, async ({ playwright }) => {
    // Arrange
    const extensionPath = path.resolve('.output/chrome-mv3');
    const context = await playwright.chromium.launchPersistentContext('', {
      channel: 'chromium',
      headless: true,
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`,
      ],
    });

    try {
      const serviceWorker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
      await context.route('https://example.com/**', async route => route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><title>Product</title>',
      }));
      const page = await context.newPage();
      await page.goto('https://example.com/product?page=2');
      await page.bringToFront();
      const readBadge = async () => serviceWorker.evaluate(async () => {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        return chrome.action.getBadgeText({ tabId: tab.id });
      });
      // Let the badge update from page load finish first
      await page.waitForTimeout(500);

      // Act
      await serviceWorker.evaluate(async menuItemId => {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        // Playwright cannot open the native menu, so send Chrome's own click event
        chrome.contextMenus.onClicked.dispatch({ menuItemId, linkUrl: 'https://example.com/product?page=2' }, tab);
      }, menuItem.id);

      // Assert
      await expect.poll(readBadge, { intervals: [50] }).toBe('0');
      // Switching away and back must not clear the feedback early
      await serviceWorker.evaluate(async () => {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        chrome.tabs.onActivated.dispatch({ tabId: tab.id, windowId: tab.windowId });
      });
      await page.waitForTimeout(500);
      expect(await readBadge()).toBe('0');
      await expect.poll(readBadge).toBe('');
      await expect(page).toHaveURL('https://example.com/product?page=2');
    } finally {
      // Release the isolated browser profile even after a failure
      await context.close();
    }
  });
}

test('rapid events on one tab update its badge once with the right count', async ({ playwright }) => {
  // Arrange
  const extensionPath = path.resolve('.output/chrome-mv3');
  const context = await playwright.chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    args: [
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`,
    ],
  });

  try {
    const serviceWorker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
    await context.route('https://example.com/**', async route => route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><title>Product</title>',
    }));
    const page = await context.newPage();
    await page.goto('https://example.com/product?utm_source=google&fbclid=1');
    await page.bringToFront();
    // Let the badge update from page load finish first
    await page.waitForTimeout(500);

    // Act
    const badgeTexts = await serviceWorker.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      const writtenTexts = [];
      const originalSetBadgeText = chrome.action.setBadgeText;
      chrome.action.setBadgeText = async details => {
        writtenTexts.push(details.text);
        return originalSetBadgeText.call(chrome.action, details);
      };
      // Same event Chrome sends on each tab switch; the burst lasts longer than the 100 ms wait
      for (let switchCount = 0; switchCount < 10; switchCount += 1) {
        chrome.tabs.onActivated.dispatch({ tabId: tab.id, windowId: tab.windowId });
        await new Promise(resolve => setTimeout(resolve, 20));
      }
      const textsDuringBurst = [...writtenTexts];
      await new Promise(resolve => setTimeout(resolve, 600));
      return { textsDuringBurst, textsAfterBurst: writtenTexts };
    });

    // Assert
    expect(badgeTexts).toEqual({ textsDuringBurst: [], textsAfterBurst: ['2'] });
  } finally {
    // Release the isolated browser profile even after a failure
    await context.close();
  }
});
