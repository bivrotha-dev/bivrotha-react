# Changelog

All notable changes to this SDK. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [semver](https://semver.org/) (see STABILITY.md).

## [Unreleased]

### Removed

- **Breaking.** Feature flags and experiments are gone: `useFlag`, `useFlagValue`, `useFlagResult`, `useFlagValueResult`, `BootstrapContext` and the `FlagsDocument` type.

### Migration

- Use a feature flag product (any OpenFeature provider, for example) for flags and experiments.

## [0.5.1] - 2026-12-23

### Fixed

- `@bivrotha/react` 0.5.0 could not be loaded by Node or by webpack (and so by Next.js): the built files imported
  `./client` without its `.js` extension. Upgrade to 0.5.1.

## [0.5.0] - 2026-12-22

The deprecation-notice period and the release-candidate week were waived for this pre-1.0 release; see Migration.

### Added

- `@bivrotha/react/components`: `<ConsentGate purpose>`, `<TrackView event>` and `<TrackClick event>`.
- `useScreenTracking(pathname, segments?, attrs?)` in `@bivrotha/react/client` (DX-48): one `screen` per route change through the client's optional `screen()`, named by the route pattern with the path as an attribute; usage with a file-based router is `useScreenTracking(usePathname(), useSegments())` in the root layout. The router is never imported.
- `@bivrotha/react/client` (DX-47): the provider (`<BivrothaProvider client={...}>`) and every hook (`useFlag`, `useFlagValue`, `useProfile`, `useRecommendations`, `useConsent`, `useTrack`, `useLookalike`, `useLookalikeScore`) typed against `BivrothaClient`, the contract the browser, React Native and Node clients share, with no import of `@bivrotha/sdk`: the React Native client uses the same hooks. `@bivrotha/sdk` is an optional peer dependency. The root entry re-exports all of it and keeps `<BivrothaProvider options={...}>` and `instance`; it also takes `client`. `useConsent` on a client that cannot answer for a purpose leaves it `unknown`.
- Result hooks with a loading and error state (DX-32): `useFlagResult`, `useFlagValueResult<T>`,
  `useProfileResult`, `useRecommendationsResult`, `useMessages` (with `markRead`) and
  `usePreferences` (with `set`, `clear`, `notInterested`, `hideBrand`) return
  `{ data, status: "idle" | "loading" | "ready" | "error", error? }`; `useFlagValue<T>` returns the
  typed value. Each takes `{ suspense: true }` to throw the pending read to `<Suspense>` and an error
  to the error boundary. Without personalization a flag result is `ready` with the fallback and
  sends no request.
- `bootstrap` (DX-25): `useFlag` shows the variant the server decided on its first render, on the
  server and in the browser; it starts from `flagSync` once the instance exists. Existing hooks keep
  their return types.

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
