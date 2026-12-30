# Changelog

## [Unreleased]

### Fixed

- Count tracking parameters in the URL hash, such as `#utm_source=google`, so the popup, badge, and right-click menu offer the cleaned URL (#29).

## [1.3.0] - 2026-12-30

### Added

- Remove the Yandex Search tracking parameter `ysclid` (#17).
- Show a brief `0` badge when a right-click action finds nothing to remove, instead of no response (#15).

### Changed

- Copy only the real title in Markdown links for GitHub pull requests, issues, and discussions. The author, number, and repository no longer appear in the link text.
- Update the badge once after a burst of tab events (#3).

### Removed

- Remove the unused `escapeHtml()` method and its `innerHTML` read from the popup (#4).

## [1.2.2] - 2026-11-03

### Fixed

- Remove all `utm_` tracking parameters regardless of casing, including vendor-specific fields such as `utm_campaignId` in Claude onboarding emails.
- Remove the `#ctaButton` email link marker from Claude Platform documentation URLs, including when it is the only remaining tracking element.
- Preserve functional query parameters, documentation heading anchors, and `#ctaButton` anchors outside Claude Platform documentation.

## [1.2.1] - 2026-10-08

### Changed

- Show a clipboard icon on the Markdown link copy button, matching the other copy button.
