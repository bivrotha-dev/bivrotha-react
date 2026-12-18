# Changelog

All notable changes to this SDK. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [semver](https://semver.org/) (see STABILITY.md).

## [Unreleased]

### Added

- `useLookalike(context, options)`: the lookalike answer for the current anonymous visitor, null
  until loaded. Known users (`accountId`) need a server key and are refused in the browser.

## [0.3.0] - 2026-12-18

### Changed

- Version aligned to 0.3.0 with every other Bivrotha SDK.

## [0.1.0] - 2026-12-17

### Added

- React bindings for `@bivrotha/sdk`: `BivrothaProvider`, `useBivrotha`, `useFlag`, `useProfile`, `useRecommendations`, `useConsent`, `useTrack`.
- `usePageView(path)`: `page_view` on each path change, for routers that bypass history.pushState.
