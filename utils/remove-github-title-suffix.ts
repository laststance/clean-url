// Pull request, issue, and discussion pages, including subpages such as `/pull/47/files`
const GITHUB_NUMBERED_PAGE = /^https:\/\/github\.com\/[^/]+\/[^/]+\/(?:pull|issues|discussions)\/\d+/;

// Text GitHub adds after the real title on pull request, issue, and discussion pages
const GITHUB_TITLE_SUFFIXES = [
  / by \S+ · Pull Request #\d+ · [^\s/]+\/\S+$/,
  / · Issue #\d+ · [^\s/]+\/\S+$/,
  / · [^\s/]+\/\S+ · Discussion #\d+$/
];

/**
 * Keeps only the real title of a GitHub pull request, issue, or discussion, so copied Markdown links stay short. Called by {@link formatMarkdownLink} on each copy.
 * @param title - Tab title with whitespace already collapsed to single spaces.
 * @param url - Tab URL; only GitHub pull request, issue, and discussion titles change.
 * @returns
 * - On a GitHub pull request, issue, or discussion: the title without author, number, and repository
 * - On any other page: the title as given
 * @example
 * removeGithubTitleSuffix('Fix bug by octocat · Pull Request #1 · octo/app', 'https://github.com/octo/app/pull/1') // => 'Fix bug'
 * removeGithubTitleSuffix('Issues · octo/app', 'https://github.com/octo/app/issues') // => 'Issues · octo/app'
 */
export function removeGithubTitleSuffix(title: string, url: string): string {
  // Other pages can use the same words in a title, so leave them alone
  if (!GITHUB_NUMBERED_PAGE.test(url)) {
    return title;
  }

  // Signed-out pages also end with the site name
  const titleWithoutSiteName = title.replace(/ · GitHub$/, '');
  const matchedSuffix = GITHUB_TITLE_SUFFIXES.find(suffix => suffix.test(titleWithoutSiteName));

  return matchedSuffix ? titleWithoutSiteName.replace(matchedSuffix, '') : title;
}
