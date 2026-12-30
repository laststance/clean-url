/**
 * Unit tests for short GitHub titles in copied Markdown links.
 */

import { describe, test, expect } from 'vitest';

import { formatMarkdownLink } from '../../utils/format-markdown-link';

describe('Markdown link for a GitHub page', () => {
  test('pull request link keeps only the pull request title', () => {
    // Arrange
    const title = 'chore: upgrade dependencies to latest by ryota-murakami · Pull Request #47 · ryota-murakami/coffee-timer';
    const url = 'https://github.com/ryota-murakami/coffee-timer/pull/47';

    // Act
    const markdown = formatMarkdownLink(title, url);

    // Assert
    expect(markdown).toBe(
      '[chore: upgrade dependencies to latest](https://github.com/ryota-murakami/coffee-timer/pull/47)',
    );
  });

  test('signed-out pull request link also drops the trailing site name', () => {
    // Arrange
    const title = 'chore: upgrade dependencies to latest by ryota-murakami · Pull Request #47 · ryota-murakami/coffee-timer · GitHub';
    const url = 'https://github.com/ryota-murakami/coffee-timer/pull/47/files';

    // Act
    const markdown = formatMarkdownLink(title, url);

    // Assert
    expect(markdown).toBe(
      '[chore: upgrade dependencies to latest](https://github.com/ryota-murakami/coffee-timer/pull/47/files)',
    );
  });

  test('pull request title that contains "by" keeps its own words and drops a bot author', () => {
    // Arrange
    const title = 'Sort by date by dependabot[bot] · Pull Request #8 · octo/app.js';
    const url = 'https://github.com/octo/app.js/pull/8';

    // Act
    const markdown = formatMarkdownLink(title, url);

    // Assert
    expect(markdown).toBe('[Sort by date](https://github.com/octo/app.js/pull/8)');
  });

  test('issue link keeps only the issue title', () => {
    // Arrange
    const title = 'add new track · Issue #17 · laststance/clean-url';
    const url = 'https://github.com/laststance/clean-url/issues/17';

    // Act
    const markdown = formatMarkdownLink(title, url);

    // Assert
    expect(markdown).toBe('[add new track](https://github.com/laststance/clean-url/issues/17)');
  });

  test('discussion link keeps only the discussion title', () => {
    // Arrange
    const title = 'Deep Dive: Caching and Revalidating · vercel/next.js · Discussion #54075';
    const url = 'https://github.com/vercel/next.js/discussions/54075';

    // Act
    const markdown = formatMarkdownLink(title, url);

    // Assert
    expect(markdown).toBe(
      '[Deep Dive: Caching and Revalidating](https://github.com/vercel/next.js/discussions/54075)',
    );
  });

  test('issue list link keeps its full title', () => {
    // Arrange
    const title = 'Issues · laststance/clean-url';
    const url = 'https://github.com/laststance/clean-url/issues';

    // Act
    const markdown = formatMarkdownLink(title, url);

    // Assert
    expect(markdown).toBe(
      '[Issues · laststance/clean-url](https://github.com/laststance/clean-url/issues)',
    );
  });

  test('repository link keeps a description that looks like an issue title', () => {
    // Arrange
    const title = 'octo/app: Notes · Issue #17 · octo/app';
    const url = 'https://github.com/octo/app';

    // Act
    const markdown = formatMarkdownLink(title, url);

    // Assert
    expect(markdown).toBe('[octo/app: Notes · Issue #17 · octo/app](https://github.com/octo/app)');
  });

  test('page on another site keeps a title that looks like a GitHub pull request', () => {
    // Arrange
    const title = 'Fix bug by octocat · Pull Request #1 · octo/app';
    const url = 'https://example.com/octo/app/pull/1';

    // Act
    const markdown = formatMarkdownLink(title, url);

    // Assert
    expect(markdown).toBe(
      '[Fix bug by octocat · Pull Request #1 · octo/app](https://example.com/octo/app/pull/1)',
    );
  });
});
