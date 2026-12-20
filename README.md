# @bivrotha/react

React bindings for Bivrotha, for the web (`@bivrotha/sdk`) and for React Native (`@bivrotha/react-native`): one set of hooks over one client contract.

```
npm install @bivrotha/sdk @bivrotha/react
```

`@bivrotha/sdk` is an optional peer dependency: the web layer of this package needs it (keep one copy, `npm ls @bivrotha/sdk`), the React Native entry below does not. Formats: ESM only; source maps ship with the package. Jest needs `transformIgnorePatterns` (or `--experimental-vm-modules`) for an ESM-only package; Vitest needs nothing.

```tsx
import {
  BivrothaProvider,
  useFlag,
  useProfile,
  useRecommendations,
  useTrack,
} from "@bivrotha/react";

<BivrothaProvider options={{ propertyKey: "bvp_…", consent: "MyCmp", pollMs: 60000 }}>
  <App />
</BivrothaProvider>;

function Checkout() {
  const variant = useFlag("checkout"); // "control" until known
  const profile = useProfile(["affinity:*", "intent"]); // {} without personalization consent
  const items = useRecommendations({ candidateIds: skus, limit: 4 });
  const track = useTrack();
  return <button onClick={() => track("checkout_started")}>{variant}</button>;
}
```

| Export                          | Returns                                                                                                                       |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `BivrothaProvider`              | `options` (creates and destroys an instance), `instance` (one you created; the provider never destroys it) or `client`        |
| `useBivrotha()`                 | the instance, or null before it exists                                                                                        |
| `useFlag(key, fallback?)`       | variant string; updates live with `pollMs`                                                                                    |
| `useProfile(patterns?)`         | profile features matching globs                                                                                               |
| `useRecommendations(opts)`      | ranked `{ id, score }[]`                                                                                                      |
| `useLookalike(ctx, opts)`       | lookalike answer for the current anonymous visitor (docs/lookalikes.md), null until loaded; `accountId` needs a visitor token |
| `useLookalikeScore(seed, opts)` | `{ score, percentile }` against a seed, null until loaded                                                                     |
| `useConsent()`                  | `{ analytics, personalization }` status                                                                                       |
| `useTrack()`                    | stable `track`                                                                                                                |

## React Native

The hooks are typed against `BivrothaClient`, the contract the browser, React Native and Node
clients share, and live in their own entry that imports no Bivrotha package:

```
npm install @bivrotha/react-native @bivrotha/react
```

```tsx
import { BivrothaProvider, useFlag, useProfile, useRecommendations } from "@bivrotha/react/client";

<BivrothaProvider client={bvr}>
  <App />
</BivrothaProvider>;
```

`bvr` is the `new Bivrotha(...)` client of `@bivrotha/react-native`; any other `BivrothaClient` works
the same. The entry has the provider (`client`), `useBivrotha`, `useFlag`, `useFlagValue`,
`useProfile`, `useRecommendations`, `useConsent`, `useTrack`, `useLookalike` and `useLookalikeScore`
(the last two answer `null` for a client without a lookalike read). A root `client.js` shim serves
Metro versions without package `exports` support. Web imports from `@bivrotha/react` are unchanged
and also take `client`.

SSR safe: nothing is created on the server and hooks return their fallbacks until mounted.
Next.js: use `@bivrotha/next`. Full reference: `@bivrotha/sdk` `docs/frameworks.md`.

## Typed events

Generate one file from the tracking plan and every `track` is checked at compile time, with no
type parameter:

```sh
npm i -D @bivrotha/cli
npx bivrotha login                                           # once
npx bivrotha generate --live --format ts-augment --out src   # writes src/bivrotha-events.d.ts
```

```tsx
import { money } from "@bivrotha/sdk";

const track = useTrack();
track("purchase", { order_id: "o_1", revenue: money(42, "EUR") });
track("purchse", {}); // compile error: unknown event
```

The file merges your events into `Register` of `@bivrotha/sdk`, which `useTrack`, `useBivrotha`
and the provider's instance read. `bivrotha generate` signs in with your `bivrotha login` profile,
or with `BIVROTHA_TOKEN` and `BIVROTHA_ORG` (`npx bivrotha-events --api` is the older name of the
same generator). `bivrotha generate flags` does the same for `useFlag` keys. To type one instance
only, create it with `createInstance<Events>()` and pass it as `instance`.

The provider never destroys an instance you pass in.

## Consent

`consent` takes your consent management platform's (CMP) window global name, a CMP adapter from
`@bivrotha/sdk/consent`, or your own `{ status(purpose), subscribe(fn) }` gate.
`useConsent()` re-renders when the visitor's choice changes, so you can hide personalised UI until
`personalization` is `"granted"`. Without it, `useFlag`, `useProfile` and `useRecommendations`
return their fallbacks and fetch nothing.

## Testing

Render under a provider with no `options` and no `instance`: every hook returns its fallback
(`"control"`, `{}`, `[]`) and `useTrack()` is a no-op, so components render without network calls.

## Links

[SDK reference](https://github.com/bivrotha-dev/bivrotha-js/blob/main/docs/reference.md) ·
[frameworks](https://github.com/bivrotha-dev/bivrotha-js/blob/main/docs/frameworks.md) ·
[SDK matrix](https://bivrotha.com/docs/sdks) ·
[known issues](https://bivrotha.com/docs/known-issues) · [CHANGELOG.md](CHANGELOG.md)

Found a problem with this package or its docs? [Open an issue](https://github.com/bivrotha-dev/bivrotha-react/issues/new?template=sdk.yml).

## Options by release

The release that added each option of the public option types (TSDoc `@since`, or `sdk/since/react.json`).
Generated by `node tools/sdk-since.mjs`; `node tools/sdk-surface.mjs --check` fails when an option or
exported symbol has no release.

<!-- since:options:start -->
This package has no option types.
<!-- since:options:end -->
