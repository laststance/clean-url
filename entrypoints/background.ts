/**
 * Clean URL Extension - Background Service Worker
 * Handles badge updates, tab monitoring, and extension lifecycle
 */

// @ts-ignore - WXT global import issue
declare const defineBackground: any;
import { cleanUrl, analyzeUrl } from '../utils/clean-url-logic';
import { BADGE } from '../utils/config';

// Pending badge update per tab, so repeated tab events restart one timer
const badgeUpdateTimers = new Map<number, ReturnType<typeof setTimeout>>();

// Tabs that show the "0" badge now, so a tab switch does not clear it early
const noChangesBadgeTabs = new Set<number>();

export default defineBackground({
  main: () => {
    console.log('Clean URL background service worker initialized');

    // Setup context menus on installation
    setupContextMenus();

    // Extension installation/startup
    chrome.runtime.onInstalled.addListener((details) => {
      handleInstallation(details);
    });

    chrome.runtime.onStartup.addListener(() => {
      handleStartup();
    });

    // Tab updates - monitor URL changes
    chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
      handleTabUpdate(tabId, changeInfo, tab);
    });

    // Tab activation - update badge when switching tabs
    chrome.tabs.onActivated.addListener((activeInfo) => {
      handleTabActivation(activeInfo);
    });

    // Tab closed - drop its pending badge update
    chrome.tabs.onRemoved.addListener((tabId) => {
      cancelBadgeUpdate(tabId);
    });

    // Action click - optional fallback if popup fails
    chrome.action.onClicked.addListener((tab) => {
      handleActionClick(tab);
    });

    // Context menu clicks
    chrome.contextMenus.onClicked.addListener((info, tab) => {
      handleContextMenuClick(info, tab);
    });

    // Message handling for communication with popup/content scripts
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
      if (request.action === 'getTrackingCount') {
        const count = getTrackingParamCount(request.url);
        sendResponse({ count });
      } else if (request.action === 'cleanUrl') {
        const result = cleanUrl(request.url);
        sendResponse(result);
      }

      return true; // Keep message channel open for async response
    });
  }
});

/**
 * Registers the two right-click menu items. Called each time the service worker starts.
 * @returns Nothing; Chrome creates the items asynchronously.
 * @example
 * setupContextMenus() // menu shows 'Open with cleaned URL' and 'Clean this link'
 */
function setupContextMenus(): void {
  try {
    // Remove existing context menus first (in case of reload)
    chrome.contextMenus.removeAll(() => {
      // Create new context menus
      chrome.contextMenus.create({
        id: 'clean-current-url',
        title: 'Open with cleaned URL',
        contexts: ['page'],
        documentUrlPatterns: ['http://*/*', 'https://*/*']
      });

      chrome.contextMenus.create({
        id: 'clean-link-url',
        title: 'Clean this link',
        contexts: ['link'],
        targetUrlPatterns: ['http://*/*', 'https://*/*']
      });
    });
  } catch (error) {
    console.error('Error setting up context menus:', error);
  }
}

/**
 * Logs the install or update and fills every tab badge. Called by `chrome.runtime.onInstalled`.
 * @param details - Install reason and, after an update, the previous version.
 * @returns Nothing; badge updates run asynchronously.
 * @example
 * handleInstallation({ reason: 'install' }) // shows the welcome message
 */
function handleInstallation(details: chrome.runtime.InstalledDetails): void {
  console.log('Clean URL extension installed:', details.reason);

  if (details.reason === 'install') {
    // First installation
    showWelcomeNotification();
  } else if (details.reason === 'update') {
    // Extension updated
    console.log('Extension updated from version:', details.previousVersion);
  }

  // Initialize badge for all tabs
  updateAllTabBadges();
}

/**
 * Fills every tab badge when the browser starts. Called by `chrome.runtime.onStartup`.
 * @returns Nothing; badge updates run asynchronously.
 * @example
 * handleStartup() // restored tabs show their tracking parameter count
 */
function handleStartup(): void {
  console.log('Clean URL extension started');
  updateAllTabBadges();
}

/**
 * Requests a badge update once a page finishes loading. Called by `chrome.tabs.onUpdated`.
 * @param tabId - Tab that changed.
 * @param changeInfo - Changed fields; only `status: 'complete'` matters here.
 * @param tab - Tab state after the change.
 * @returns Nothing; the badge changes after {@link BADGE}.UPDATE_DELAY_MS.
 * @example
 * handleTabUpdate(1, { status: 'complete' }, tab) // schedules one badge update
 */
function handleTabUpdate(
  tabId: number,
  changeInfo: Parameters<Parameters<typeof chrome.tabs.onUpdated.addListener>[0]>[1],
  tab: chrome.tabs.Tab
): void {
  // Only process when URL changes and is complete
  if (changeInfo.status === 'complete' && tab.url) {
    scheduleBadgeUpdate(tabId);
  }
}

/**
 * Requests a badge update for the tab the user switched to. Called by `chrome.tabs.onActivated`.
 * @param activeInfo - ID of the newly active tab.
 * @returns Nothing; the badge changes after {@link BADGE}.UPDATE_DELAY_MS.
 * @example
 * handleTabActivation({ tabId: 1, windowId: 1 }) // schedules one badge update
 */
function handleTabActivation(activeInfo: Parameters<Parameters<typeof chrome.tabs.onActivated.addListener>[0]>[0]): void {
  // The "0" badge already has its own pending update
  if (noChangesBadgeTabs.has(activeInfo.tabId)) {
    return;
  }

  scheduleBadgeUpdate(activeInfo.tabId);
}

/**
 * Cleans the tab directly when no popup opens. Called by `chrome.action.onClicked`.
 * @param tab - Tab that was active on the click.
 * @returns Promise that resolves after navigation or a "nothing to remove" message.
 * @example
 * await handleActionClick(tab) // tab moves to its cleaned URL
 */
async function handleActionClick(tab: chrome.tabs.Tab): Promise<void> {
  // Fallback: if popup doesn't open, try to clean URL directly
  console.log('Action clicked, attempting direct URL cleaning');

  if (tab.url && tab.id) {
    const result = cleanUrl(tab.url);

    if (result.success && result.hasChanges && result.cleanedUrl) {
      try {
        await chrome.tabs.update(tab.id, { url: result.cleanedUrl });
        showNotification(
          'URL Cleaned!',
          `Removed ${result.removedCount} tracking parameters`
        );
      } catch (error) {
        console.error('Error applying cleaned URL:', error);
      }
    } else {
      showNotification(
        'Clean URL',
        'No tracking parameters found in this URL'
      );
    }
  }
}

/**
 * Routes a right-click menu choice to the matching cleaner. Called by `chrome.contextMenus.onClicked`.
 * @param info - Clicked menu item and, for links, the link URL.
 * @param tab - Tab that holds the clicked page; Chrome can omit it.
 * @returns Promise that resolves after the cleaner finishes.
 * @example
 * await handleContextMenuClick({ menuItemId: 'clean-link-url', linkUrl }, tab) // opens the cleaned link in a new tab
 */
async function handleContextMenuClick(
  info: chrome.contextMenus.OnClickData,
  tab?: chrome.tabs.Tab
): Promise<void> {
  console.log('Context menu clicked:', info.menuItemId, 'tab:', tab?.id, 'linkUrl:', info.linkUrl);

  // Handle "Clean this link" - opens cleaned URL in NEW tab
  if (info.menuItemId === 'clean-link-url' && info.linkUrl) {
    await cleanUrlFromContextWithNavigate(info.linkUrl, tab?.id);
    return;
  }

  // Handle "Open with cleaned URL" - updates current tab
  if (info.menuItemId === 'clean-current-url' && tab?.url) {
    const urlToClean = tab.url;

    // If tab is undefined (can happen in MV3), get the current active tab
    let targetTab = tab;
    if (!targetTab) {
      try {
        const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
        targetTab = activeTab;
        console.log('Retrieved active tab:', targetTab?.id);
      } catch (error) {
        console.error('Error getting active tab:', error);
        return;
      }
    }

    if (targetTab) {
      await cleanUrlFromContext(urlToClean, targetTab);
    } else {
      console.error('No target tab available for context menu action');
    }
    return;
  }

  console.log('No URL to clean or unrecognized menu item');
}

/**
 * Moves the current tab to its cleaned URL. Called by {@link handleContextMenuClick} for "Open with cleaned URL".
 * @param url - URL to clean.
 * @param tab - Tab to navigate, or to mark with a "0" badge when nothing changes.
 * @returns Promise that resolves after navigation or feedback.
 * @example
 * await cleanUrlFromContext('https://example.com/?fbclid=1', tab) // tab opens https://example.com/
 */
async function cleanUrlFromContext(url: string, tab: chrome.tabs.Tab): Promise<void> {
  const result = cleanUrl(url);

  if (result.success && result.hasChanges && result.cleanedUrl) {
    try {
      // Navigate to cleaned URL (primary user feedback)
      if (tab.id) {
        await chrome.tabs.update(tab.id, { url: result.cleanedUrl });
      }

      // Also copy cleaned URL to clipboard for convenience
      await copyToClipboard(result.cleanedUrl);

      showNotification(
        'URL Cleaned!',
        `Removed ${result.removedCount} tracking parameters`
      );
    } catch (error) {
      console.error('Error handling context menu clean:', error);
      showNotification(
        'Error',
        'Failed to clean URL'
      );
    }
  } else {
    await showNoChangesBadge(tab.id);
    showNotification(
      'Clean URL',
      'No tracking parameters found in this URL'
    );
  }
}

/**
 * Clean URL from context menu and open in a NEW tab.
 * Used for "Clean this link" action where user expects new tab behavior.
 * @param url - The URL to clean (typically a link's href)
 * @param sourceTabId - Tab that holds the link; shows a "0" badge when nothing changes
 * @returns Promise that resolves when new tab is created
 * @example
 * await cleanUrlFromContextWithNavigate('https://example.com/?fbclid=1', 1) // new tab opens https://example.com/
 */
async function cleanUrlFromContextWithNavigate(url: string, sourceTabId?: number): Promise<void> {
  const result = cleanUrl(url);

  if (result.success && result.hasChanges && result.cleanedUrl) {
    try {
      // Open cleaned URL in a new tab (expected behavior for link clicks)
      await chrome.tabs.create({ url: result.cleanedUrl });

      // Also copy cleaned URL to clipboard for convenience
      await copyToClipboard(result.cleanedUrl);

      showNotification(
        'URL Cleaned!',
        `Removed ${result.removedCount} tracking parameters. Opened in new tab.`
      );
    } catch (error) {
      console.error('Error opening cleaned URL in new tab:', error);
      showNotification(
        'Error',
        'Failed to open cleaned URL'
      );
    }
  } else {
    await showNoChangesBadge(sourceTabId);
    showNotification(
      'Clean URL',
      'No tracking parameters found in this URL'
    );
  }
}

/**
 * Shows a brief "0" badge so a right-click action with nothing to remove still gives feedback. Called by {@link cleanUrlFromContext} and {@link cleanUrlFromContextWithNavigate}.
 * @param tabId - Tab where the user clicked; Chrome can omit it.
 * @returns Promise that resolves once the badge shows; the normal badge returns after {@link BADGE}.NO_CHANGES_DURATION_MS.
 * @example
 * await showNoChangesBadge(1) // badge: '0', then the normal badge
 */
async function showNoChangesBadge(tabId?: number): Promise<void> {
  // Without a tab there is no badge to change
  if (tabId === undefined) {
    return;
  }

  await setBadge(tabId, '0');
  scheduleBadgeUpdate(tabId, BADGE.NO_CHANGES_DURATION_MS);
  noChangesBadgeTabs.add(tabId);
}

/**
 * Drops a tab's pending badge update. Called before a new one starts and when the tab closes.
 * @param tabId - Tab whose timer should stop.
 * @returns Nothing; a tab without a timer is ignored.
 * @example
 * cancelBadgeUpdate(1) // tab 1 has no pending update
 */
function cancelBadgeUpdate(tabId: number): void {
  clearTimeout(badgeUpdateTimers.get(tabId));
  badgeUpdateTimers.delete(tabId);
  noChangesBadgeTabs.delete(tabId);
}

/**
 * Debounces badge updates per tab, so rapid switching or loading causes one update. Called by {@link handleTabUpdate}, {@link handleTabActivation}, and {@link showNoChangesBadge}.
 * @param tabId - Tab to update.
 * @param delayMs - Wait after the last request; defaults to {@link BADGE}.UPDATE_DELAY_MS.
 * @returns Nothing; the update reads the tab's URL when the timer ends.
 * @example
 * scheduleBadgeUpdate(1)
 * scheduleBadgeUpdate(1) // still one update for tab 1
 */
function scheduleBadgeUpdate(tabId: number, delayMs: number = BADGE.UPDATE_DELAY_MS): void {
  cancelBadgeUpdate(tabId);

  badgeUpdateTimers.set(tabId, setTimeout(async () => {
    badgeUpdateTimers.delete(tabId);
    noChangesBadgeTabs.delete(tabId);

    try {
      // Read the URL now, since the tab may have moved on during the wait
      const tab = await chrome.tabs.get(tabId);
      if (tab.url) {
        await updateTabBadge(tabId, tab.url);
      }
    } catch (error) {
      console.error('Error updating scheduled tab badge:', error);
    }
  }, delayMs));
}

/**
 * Shows how many tracking parameters a tab's URL has. Called by {@link scheduleBadgeUpdate} and {@link updateAllTabBadges}.
 * @param tabId - Tab to update.
 * @param url - The tab's current URL.
 * @returns Promise that resolves once the badge is set, or cleared when the count is zero.
 * @example
 * await updateTabBadge(1, 'https://example.com/?fbclid=1') // badge: '1'
 */
async function updateTabBadge(tabId: number, url: string): Promise<void> {
  if (!url || (!url.startsWith('http://') && !url.startsWith('https://'))) {
    // Clear badge for non-web pages
    await setBadge(tabId, '');
    return;
  }

  try {
    const result = analyzeUrl(url);

    if (result.success && result.removedCount > 0) {
      const badgeText = result.removedCount > BADGE.MAX_COUNT ? '99+' : result.removedCount.toString();
      await setBadge(tabId, badgeText, BADGE.TRACKING_COLOR); // Red background for tracking parameters
    } else {
      await setBadge(tabId, ''); // Clear badge if no tracking parameters
    }
  } catch (error) {
    console.error('Error updating tab badge:', error);
    await setBadge(tabId, '');
  }
}

/**
 * Updates every open tab's badge. Called by {@link handleInstallation} and {@link handleStartup}.
 * @returns Promise that resolves after the last tab.
 * @example
 * await updateAllTabBadges() // every tab shows its own count
 */
async function updateAllTabBadges(): Promise<void> {
  try {
    const tabs = await chrome.tabs.query({});

    for (const tab of tabs) {
      if (tab.url && tab.id) {
        await updateTabBadge(tab.id, tab.url);
      }
    }
  } catch (error) {
    console.error('Error updating all tab badges:', error);
  }
}

/**
 * Writes badge text and color through the Chrome API. Called by {@link updateTabBadge} and {@link showNoChangesBadge}.
 * @param tabId - Tab that shows the badge.
 * @param text - Badge text; an empty string clears it.
 * @param backgroundColor - Badge color, used only when there is text.
 * @returns Promise that resolves once Chrome applies the badge.
 * @example
 * await setBadge(1, '3', '#e53e3e') // red badge: '3'
 */
async function setBadge(tabId: number, text: string, backgroundColor: string = BADGE.DEFAULT_COLOR): Promise<void> {
  try {
    await chrome.action.setBadgeText({
      text,
      tabId
    });

    if (text) {
      await chrome.action.setBadgeBackgroundColor({
        color: backgroundColor,
        tabId
      });
    }
  } catch (error) {
    console.error('Error setting badge:', error);
  }
}

/**
 * Announces a first install. Called by {@link handleInstallation}.
 * @returns Nothing.
 * @example
 * showWelcomeNotification() // logs the welcome message
 */
function showWelcomeNotification(): void {
  showNotification(
    'Clean URL Extension Installed!',
    'Click the extension icon to remove tracking parameters from URLs. Your privacy is protected.'
  );
}

/**
 * Logs a message, since the extension has no `notifications` permission. Called by the install, click, and menu handlers.
 * @param title - Short heading.
 * @param message - Message body.
 * @returns Nothing.
 * @example
 * showNotification('URL Cleaned!', 'Removed 2 tracking parameters')
 */
function showNotification(title: string, message: string): void {
  // Note: Chrome extensions need the "notifications" permission to show notifications
  // For now, we'll just log to console. Add notifications permission to manifest if needed.
  console.log(`Notification: ${title} - ${message}`);

  // Uncomment below if you add "notifications" permission to manifest.json
  /*
  chrome.notifications.create({
    type: 'basic',
    iconUrl: 'icon-48.png',
    title: title,
    message: message
  });
  */
}

/**
 * Stores a cleaned URL in `chrome.storage`, since a service worker has no clipboard. Called after a right-click clean.
 * @param text - Cleaned URL.
 * @returns Promise that resolves once stored.
 * @example
 * await copyToClipboard('https://example.com/')
 */
async function copyToClipboard(text: string): Promise<void> {
  // Service workers can't directly access clipboard API
  // We'll store it in chrome.storage for the popup to access
  try {
    await chrome.storage.local.set({
      'cleanedUrlForClipboard': text,
      'clipboardTimestamp': Date.now()
    });
  } catch (error) {
    console.error('Error storing cleaned URL:', error);
  }
}

/**
 * Counts a URL's tracking parameters. Called for the `getTrackingCount` runtime message.
 * @param url - URL to count.
 * @returns The count, or `0` for an invalid URL.
 * @example
 * getTrackingParamCount('https://example.com/?fbclid=1') // => 1
 */
function getTrackingParamCount(url: string): number {
  try {
    const result = analyzeUrl(url);
    return result.success ? result.removedCount : 0;
  } catch (error) {
    console.error('Error getting tracking param count:', error);
    return 0;
  }
}
