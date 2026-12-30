import { removeGithubTitleSuffix } from './remove-github-title-suffix';

/**
 * Builds a pasteable Markdown link `[title](url)` for the popup clipboard action. Called by {@link CleanUrlPopup.copyMarkdownLink} when the Current URL copy button is clicked.
 * @param title - Tab title; a blank title falls back to the URL.
 * @param url - Tab URL, used as the link destination unchanged.
 * @returns One-line Markdown link with special characters escaped.
 * @example
 * formatMarkdownLink('Example Domain', 'https://example.com/') // '[Example Domain](https://example.com/)'
 */
export function formatMarkdownLink(title: string, url: string): string {
  // Prefer a trimmed title; use the URL when Chrome has not set one
  const rawTitle = title.trim() || url;
  // Collapse whitespace so multi-line tab titles stay on one Markdown line
  const normalizedTitle = rawTitle.replace(/\s+/g, ' ');
  const pageTitle = removeGithubTitleSuffix(normalizedTitle, url);
  // Escape `\`, `[`, and `]` so titles like `Array[0]` stay one CommonMark link
  const linkTitle = pageTitle.replace(/[\\[\]]/g, '\\$&');

  // Angle-bracket destination keeps `(` / `)` in the URL from truncating the link
  if (url.includes('(') || url.includes(')')) {
    return `[${linkTitle}](<${url}>)`;
  }

  return `[${linkTitle}](${url})`;
}
