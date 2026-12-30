/**
 * Clean URL Extension - Popup Logic
 * Handles user interactions and URL cleaning functionality
 */

import { analyzeUrl, type AnalyzeUrlResult } from '../../utils/clean-url-logic';
import { UI, URLS } from '../../utils/config';
import { formatMarkdownLink } from '../../utils/format-markdown-link';

// Get extension version from manifest (single source of truth)
const manifest = chrome.runtime.getManifest();
const APP_VERSION = manifest.version;

/**
 * Runs the popup: reads the active tab, shows what cleaning removes, and handles copy and apply. Created once on `DOMContentLoaded`.
 * @example
 * new CleanUrlPopup()
 */
class CleanUrlPopup {
  currentTab: chrome.tabs.Tab | null = null;
  cleaningResult: AnalyzeUrlResult | null = null;
  elements: Record<string, HTMLElement> = {};

  constructor() {
    this.init();
  }

  /**
   * Prepares the popup, then loads the active tab. Called by the constructor.
   * @returns Promise that resolves once the tab's result shows.
   * @example
   * await popup.init()
   */
  async init(): Promise<void> {
    this.cacheElements();
    this.attachEventListeners();
    this.setVersion();
    await this.loadCurrentTab();
  }

  /**
   * Sets the version number in the footer from the manifest. Called by {@link CleanUrlPopup.init}.
   * @returns Nothing.
   * @example
   * popup.setVersion() // footer: 'v1.3.0'
   */
  setVersion(): void {
    const versionElement = document.getElementById('app-version');
    if (versionElement) {
      versionElement.textContent = `v${APP_VERSION}`;
    }
  }

  /**
   * Looks up every popup element once. Called by {@link CleanUrlPopup.init} before anything renders.
   * @returns Nothing; fills `elements`.
   * @example
   * popup.cacheElements()
   */
  cacheElements(): void {
    this.elements = {
      loadingState: document.getElementById('loading-state')!,
      mainContent: document.getElementById('main-content')!,
      originalUrl: document.getElementById('original-url')!,
      copyMarkdownLink: document.getElementById('copy-markdown-link')!,
      resultsSection: document.getElementById('results-section')!,
      successState: document.getElementById('success-state')!,
      noChangesState: document.getElementById('no-changes-state')!,
      errorState: document.getElementById('error-state')!,
      removedCount: document.getElementById('removed-count')!,
      cleanedUrl: document.getElementById('cleaned-url')!,
      copyCleaned: document.getElementById('copy-cleaned')!,
      applyCleanUrl: document.getElementById('apply-clean-url')!,
      removedParamsDetails: document.getElementById('removed-params-details')!,
      removedParamsList: document.getElementById('removed-params-list')!,
      errorMessage: document.getElementById('error-message')!,
      statsSection: document.getElementById('stats-section')!,
      statsGrid: document.getElementById('stats-grid')!,
      toastContainer: document.getElementById('toast-container')!,
      privacyLink: document.getElementById('privacy-link')!,
      helpLink: document.getElementById('help-link')!
    };
  }

  /**
   * Connects buttons and footer links to their actions. Called by {@link CleanUrlPopup.init}.
   * @returns Nothing.
   * @example
   * popup.attachEventListeners()
   */
  attachEventListeners(): void {
    // Copy buttons
    this.elements.copyMarkdownLink.addEventListener('click', () => {
      this.copyMarkdownLink();
    });

    this.elements.copyCleaned.addEventListener('click', () => {
      this.copyToClipboard(this.cleaningResult?.cleanedUrl || '', 'Cleaned URL copied!');
    });

    // Apply cleaned URL button
    this.elements.applyCleanUrl.addEventListener('click', () => {
      this.applyCleanedUrl();
    });

    // Footer links
    this.elements.privacyLink.addEventListener('click', (e) => {
      e.preventDefault();
      this.openPrivacyPolicy();
    });

    this.elements.helpLink.addEventListener('click', (e) => {
      e.preventDefault();
      this.openHelp();
    });
  }

  /**
   * Copies the current tab as Markdown via {@link formatMarkdownLink}. Triggered by the Current URL copy button.
   * @returns Nothing; a toast reports the result.
   * @example
   * this.copyMarkdownLink() // clipboard: '[Example Domain](https://example.com/)'
   */
  copyMarkdownLink(): void {
    const url = this.currentTab?.url ?? '';
    if (!url) {
      this.showToast('No URL to copy', 'error');
      return;
    }

    // Tab title is the page name; fall back to URL when Chrome has no title yet
    const title = this.currentTab?.title?.trim() || url;
    this.copyToClipboard(formatMarkdownLink(title, url), 'Markdown link copied!');
  }

  /**
   * Finds the active tab and analyzes its URL. Called by {@link CleanUrlPopup.init}.
   * @returns Promise that resolves once the result or an error shows.
   * @example
   * await popup.loadCurrentTab()
   */
  async loadCurrentTab(): Promise<void> {
    try {
      // Get the current active tab
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      
      if (!tab || !tab.url) {
        this.showError('Unable to access current tab URL');
        return;
      }

      this.currentTab = tab;
      this.analyzeUrl(tab.url);
      
    } catch (error) {
      console.error('Error getting current tab:', error);
      this.showError('Permission denied. Please refresh the page and try again.');
    }
  }

  /**
   * Cleans the tab's URL and renders the result. Called by {@link CleanUrlPopup.loadCurrentTab}.
   * @param url - The active tab's URL.
   * @returns Nothing; stores the result in `cleaningResult`.
   * @example
   * popup.analyzeUrl('https://example.com/?fbclid=1')
   */
  analyzeUrl(url: string): void {
    try {
      // Use the URL cleaning logic (now using standard ES module import)
      this.cleaningResult = analyzeUrl(url);

      this.hideLoading();
      this.displayResults();

    } catch (error) {
      console.error('Error analyzing URL:', error);
      this.showError('Failed to analyze URL');
    }
  }

  /**
   * Picks the success, no-changes, or error view. Called by {@link CleanUrlPopup.analyzeUrl}.
   * @returns Nothing.
   * @example
   * popup.displayResults()
   */
  displayResults(): void {
    // Show original URL
    this.elements.originalUrl.textContent = this.truncate(this.currentTab!.url ?? '', UI.TRUNCATE.URL_MAX_LENGTH, 'url');

    if (!this.cleaningResult) {
      this.showError('Failed to analyze URL');
      return;
    }

    if (!this.cleaningResult.success) {
      this.showError(this.cleaningResult.error ?? 'Unknown error occurred');
      return;
    }

    if (this.cleaningResult.hasChanges) {
      this.showSuccessState();
    } else {
      this.showNoChangesState();
    }
  }

  /**
   * Shows the cleaned URL and what was removed. Called by {@link CleanUrlPopup.displayResults}.
   * @returns Nothing.
   * @example
   * popup.showSuccessState()
   */
  showSuccessState(): void {
    const result = this.cleaningResult;

    if (!result) {
      this.showError('Failed to analyze URL');
      return;
    }

    // Update removed count
    const countText = result.removedCount === 1
      ? '1 tracking parameter removed'
      : `${result.removedCount} tracking parameters removed`;
    this.elements.removedCount.textContent = countText;

    // Show cleaned URL
    this.elements.cleanedUrl.textContent = this.truncate(result.cleanedUrl ?? '', UI.TRUNCATE.URL_MAX_LENGTH, 'url');

    // Populate removed parameters list
    this.populateRemovedParams(result.removedParams);

    // Show statistics if available
    if (result.summary) {
      this.showStatistics(result.summary);
    }

    // Show success state
    this.elements.successState.style.display = 'block';
    this.elements.noChangesState.style.display = 'none';
    this.elements.errorState.style.display = 'none';
  }

  /**
   * Shows that the URL is already clean. Called by {@link CleanUrlPopup.displayResults}.
   * @returns Nothing.
   * @example
   * popup.showNoChangesState()
   */
  showNoChangesState(): void {
    this.elements.successState.style.display = 'none';
    this.elements.noChangesState.style.display = 'block';
    this.elements.errorState.style.display = 'none';
  }

  /**
   * Replaces the result with an error message. Called when the tab or its URL cannot be read.
   * @param message - Text for the user.
   * @returns Nothing.
   * @example
   * popup.showError('Failed to analyze URL')
   */
  showError(message: string): void {
    this.hideLoading();
    this.elements.errorMessage.textContent = message;
    this.elements.successState.style.display = 'none';
    this.elements.noChangesState.style.display = 'none';
    this.elements.errorState.style.display = 'block';
  }

  /**
   * Displays removed query parameters as text after a successful cleanup.
   *
   * Called by {@link CleanUrlPopup.showSuccessState}; URL values never become HTML.
   * @param removedParams - Query keys and values removed from the current URL.
   * @example
   * popup.populateRemovedParams([{ key: 'utm_source', value: 'newsletter' }]);
   */
  populateRemovedParams(removedParams: AnalyzeUrlResult['removedParams']): void {
    // Hide the details when the cleanup removed no parameters.
    if (!removedParams || removedParams.length === 0) {
      this.elements.removedParamsDetails.style.display = 'none';
      return;
    }
    const items = removedParams.map(param => {
      const item = document.createElement('div');
      item.className = 'param-item';
      const key = document.createElement('span');
      key.className = 'param-key';
      key.textContent = param.key;
      const value = document.createElement('span');
      value.className = 'param-value';
      value.textContent = this.truncate(param.value, UI.TRUNCATE.PARAM_VALUE_MAX_LENGTH, 'text');
      item.append(key, value);
      return item;
    });
    this.elements.removedParamsList.replaceChildren(...items);
    this.elements.removedParamsDetails.style.display = 'block';
  }

  /**
   * Displays nonzero tracking-category totals after a successful cleanup.
   *
   * Called by {@link CleanUrlPopup.showSuccessState} when the result includes a summary.
   * @param summary - Removed parameter totals grouped by tracking category.
   * @example
   * popup.showStatistics({ utm: 1, social: 0, ads: 0, affiliate: 0, email: 0, analytics: 0 });
   */
  showStatistics(summary: AnalyzeUrlResult['summary']): void {
    const stats = [
      { label: 'UTM', count: summary.utm },
      { label: 'Social', count: summary.social },
      { label: 'Ads', count: summary.ads },
      { label: 'Email', count: summary.email }
    ].filter(stat => stat.count > 0);
    // Keep the section hidden when every displayed category is empty.
    if (stats.length === 0) {
      this.elements.statsSection.style.display = 'none';
      return;
    }
    const items = stats.map(stat => {
      const item = document.createElement('div');
      item.className = 'stat-item';
      const count = document.createElement('span');
      count.className = 'stat-count';
      count.textContent = String(stat.count);
      const label = document.createElement('span');
      label.className = 'stat-label';
      label.textContent = stat.label;
      item.append(count, label);
      return item;
    });
    this.elements.statsGrid.replaceChildren(...items);
    this.elements.statsSection.style.display = 'block';
  }

  /**
   * Moves the tab to the cleaned URL, then closes the popup. Triggered by the Apply Cleaned URL button.
   * @returns Promise that resolves after navigation starts or an error toast shows.
   * @example
   * await popup.applyCleanedUrl()
   */
  async applyCleanedUrl(): Promise<void> {
    if (!this.cleaningResult || !this.cleaningResult.cleanedUrl) {
      this.showToast('No cleaned URL to apply', 'error');
      return;
    }

    if (!this.currentTab?.id) {
      this.showToast('Unable to access current tab', 'error');
      return;
    }

    try {
      // Navigate to the cleaned URL
      await chrome.tabs.update(this.currentTab.id, {
        url: this.cleaningResult.cleanedUrl
      });

      this.showToast('Applied cleaned URL!', 'success');

      // Close the popup after a short delay
      setTimeout(() => {
        window.close();
      }, UI.TIMING.APPLY_URL_DELAY);

    } catch (error) {
      console.error('Error applying cleaned URL:', error);
      this.showToast('Failed to apply cleaned URL', 'error');
    }
  }

  /**
   * Copies text and shows a toast. Called by both copy buttons.
   * @param text - Text to copy.
   * @param successMessage - Toast text after a successful copy.
   * @returns Promise that resolves after the copy attempt.
   * @example
   * await popup.copyToClipboard('https://example.com/', 'Cleaned URL copied!')
   */
  async copyToClipboard(text: string, successMessage: string = 'Copied to clipboard!'): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.showToast(successMessage, 'success');
    } catch (error) {
      console.error('Failed to copy to clipboard:', error);
      
      // Fallback for older browsers
      try {
        const textArea = document.createElement('textarea');
        textArea.value = text;
        textArea.style.position = 'fixed';
        textArea.style.opacity = '0';
        document.body.appendChild(textArea);
        textArea.select();
        document.execCommand('copy');
        document.body.removeChild(textArea);
        this.showToast(successMessage, 'success');
      } catch {
        this.showToast('Failed to copy to clipboard', 'error');
      }
    }
  }

  /**
   * Shows a short message that removes itself. Called after copy and apply actions.
   * @param message - Toast text.
   * @param type - Toast style.
   * @returns Nothing.
   * @example
   * popup.showToast('Markdown link copied!', 'success')
   */
  showToast(message: string, type: 'info' | 'success' | 'error' = 'info'): void {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;

    this.elements.toastContainer.appendChild(toast);

    // Remove toast after configured duration
    setTimeout(() => {
      if (toast.parentNode) {
        toast.parentNode.removeChild(toast);
      }
    }, UI.TIMING.TOAST_DURATION);
  }

  /**
   * Swaps the loading view for the main content. Called once a result or an error is ready.
   * @returns Nothing.
   * @example
   * popup.hideLoading()
   */
  hideLoading(): void {
    this.elements.loadingState.style.display = 'none';
    this.elements.mainContent.style.display = 'block';
  }

  /**
   * Shortens long text so it fits the popup. Called for URLs and removed parameter values.
   * @param text - Text to shorten.
   * @param maxLength - Longest text kept as is.
   * @param type - `'url'` keeps both ends; `'text'` keeps the start.
   * @returns The text, shortened with `...` when it is too long.
   * @example
   * popup.truncate('abcdef', 3) // => 'abc...'
   */
  truncate(text: string, maxLength: number, type: 'text' | 'url' = 'text'): string {
    if(!text ||text.length <= maxLength) return text;

    if(type === 'url'){
      const start = text.substring(0, UI.TRUNCATE.URL_START_CHARS);
      const end = text.substring(text.length - UI.TRUNCATE.URL_END_CHARS);
      return `${start}...${end}`;
    }
    return text.substring(0, maxLength) + '...';
  }

  /**
   * Opens the privacy policy in a new tab. Triggered by the footer link.
   * @returns Nothing.
   * @example
   * popup.openPrivacyPolicy()
   */
  openPrivacyPolicy(): void {
    chrome.tabs.create({
      url: URLS.PRIVACY_POLICY
    });
  }

  /**
   * Opens the README in a new tab. Triggered by the footer link.
   * @returns Nothing.
   * @example
   * popup.openHelp()
   */
  openHelp(): void {
    chrome.tabs.create({
      url: URLS.HELP
    });
  }
}

// Initialize the popup when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
  new CleanUrlPopup();
});

// Handle keyboard shortcuts
document.addEventListener('keydown', (event) => {
  // Ctrl/Cmd + C to copy cleaned URL
  if ((event.ctrlKey || event.metaKey) && event.key === 'c') {
    const cleanedUrlElement = document.getElementById('cleaned-url');
    if (cleanedUrlElement && cleanedUrlElement.textContent) {
      event.preventDefault();
      navigator.clipboard.writeText(cleanedUrlElement.textContent);
    }
  }
  
  // Enter to apply cleaned URL
  if (event.key === 'Enter') {
    const applyButton = document.getElementById('apply-clean-url');
    if (applyButton && applyButton.style.display !== 'none') {
      event.preventDefault();
      applyButton.click();
    }
  }
  
  // Escape to close popup
  if (event.key === 'Escape') {
    window.close();
  }
});
