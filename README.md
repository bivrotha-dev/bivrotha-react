# @bivrotha/react

React bindings for the Bivrotha browser SDK (`@bivrotha/sdk`).

```
npm install @bivrotha/react @bivrotha/sdk
```

```tsx
import {
  BivrothaProvider,
  useFlag,
  useProfile,
  useRecommendations,
  useTrack,
} from "@bivrotha/react";

<BivrothaProvider options={{ propertyKey: "pk_…", consent: "cookiemon", pollMs: 60000 }}>
  <App />
</BivrothaProvider>;

function Checkout() {
  const variant = useFlag("checkout"); // "control" until known
  const profile = useProfile(["interest.*"]); // {} without personalization consent
  const items = useRecommendations({ candidateIds: skus, limit: 4 });
  const track = useTrack();
  return <button onClick={() => track("checkout_started")}>{variant}</button>;
}
```

| Export                     | Returns                                                                                                     |
| -------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `BivrothaProvider`         | `options` (creates and destroys an instance) or `instance` (yours, e.g. typed `createInstance<MyEvents>()`) |
| `useBivrotha()`            | the instance, or null before it exists                                                                      |
| `useFlag(key, fallback?)`  | variant string; updates live with `pollMs`                                                                  |
| `useProfile(patterns?)`    | profile features matching globs                                                                             |
| `useRecommendations(opts)` | ranked `{ id, score }[]`                                                                                    |
| `useConsent()`             | `{ analytics, personalization }` status                                                                     |
| `useTrack()`               | stable `track`                                                                                              |

SSR safe: nothing is created on the server and hooks return their fallbacks until mounted.
Next.js: use `@bivrotha/next`. Full reference: `@bivrotha/sdk` `docs/frameworks.md`.
