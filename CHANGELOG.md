# Changelog

All notable changes to this SDK. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [semver](https://semver.org/) (see STABILITY.md).

## [Unreleased]

## [0.4.0] - 2026-12-18

### Added

- `useLookalike(context, options)` and `useLookalikeScore(seed, options)`: the lookalike answer /
  seed score for the current visitor, null until loaded. A known user (`accountId`) needs the
  visitor token; without it the edge answers 403 `server_only`.
- Re-exports `BivrothaError` and the `RecItems` / `RemovedItem` types.

## [0.3.0] - 2026-12-18

### Changed

- Version aligned to 0.3.0 with every other Bivrotha SDK.

## [0.1.0] - 2026-12-17

### Added

- React bindings for `@bivrotha/sdk`: `BivrothaProvider`, `useBivrotha`, `useFlag`, `useProfile`, `useRecommendations`, `useConsent`, `useTrack`.
- `usePageView(path)`: `page_view` on each path change, for routers that bypass history.pushState.
