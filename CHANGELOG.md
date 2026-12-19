# Changelog

All notable changes to this SDK. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [semver](https://semver.org/) (see STABILITY.md).

## [Unreleased]

### Added

- `useTrack()` and `useBivrotha()` are typed by `Register` of `@bivrotha/sdk`: with the file
  `bivrotha generate --live --format ts-augment` writes, a wrong event name or field is a compile
  error with no type parameter. `useFlag` checks its key against `Register["flags"]`
  (`bivrotha generate flags`). Without the files nothing changes.

### Changed

- Breaking install: `@bivrotha/sdk` is now a peer dependency (`>=0.4.0 <1`), no longer a dependency, so your app and
  `@bivrotha/react` resolve one copy of the SDK (two copies keep separate queues and consent state; the SDK
  now throws `two copies of @bivrotha/sdk are loaded` when it finds a second one). Install
  it next to the binding: `npm i @bivrotha/sdk @bivrotha/react`.
- Source maps (with sources) ship in the package.
- `@bivrotha/sdk` is marked optional in `peerDependenciesMeta`, so React Native apps that import only
  the client entry are not asked to install it.

### Migration

- Add `@bivrotha/sdk` to your own dependencies if it is not there yet; with pnpm, `pnpm why @bivrotha/sdk` must show one version (`pnpm.overrides` forces it).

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
