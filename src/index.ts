import {
  type ConsentStatus,
  createInstance,
  type EventMap,
  type FeatureMap,
  type FlagKey,
  type FlagOptions,
  type FullOptions,
  type InAppMessage,
  type Instance,
  type LookalikeContext,
  type LookalikeOpts,
  type LookalikeResponse,
  type LookalikeScoreResponse,
  type Purpose,
  type RecItem,
  type RecommendOpts,
  type RegisteredEvents,
} from "@bivrotha/sdk";
import {
  consentStore,
  flagResultStore,
  flagStore,
  flagValueStore,
  lookalikeScoreStore,
  lookalikeStore,
  messagesStore,
  preferencesStore,
  profileResultStore,
  profileStore,
  type Readable,
  type Result,
  type ResultStore,
  recommendationsResultStore,
  recommendationsStore,
} from "@bivrotha/sdk/svelte";
import {
  createContext,
  createElement,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

export type {
  FlagsDocument,
  FullOptions,
  InAppMessage,
  Instance,
  RecItems,
  RemovedItem,
} from "@bivrotha/sdk";
export { BivrothaError } from "@bivrotha/sdk";
export type { Result, ResultStatus } from "@bivrotha/sdk/svelte";

const Ctx = createContext<Instance | null>(null);
/** What the server decided for this visitor (`bootstrap.flags.variants`): the first render, before an instance exists. */
const Boot = createContext<Record<string, string> | undefined>(undefined);

const bootVariants = (o?: FullOptions): Record<string, string> | undefined => {
  // Fail closed like the instance: without a consent option the visitor's choice is unknown, so the
  // first render shows fallbacks. Call `serverBootstrap` with `personalization: true` only for consenting visitors.
  if (o?.consent === undefined) return undefined;
  const f = o.bootstrap?.flags;
  if (!f || Array.isArray(f)) return undefined;
  return Array.isArray((f as { flags?: unknown }).flags)
    ? (f as { variants?: Record<string, string> }).variants
    : (f as Record<string, string>);
};

export interface ProviderProps {
  /** Options for a new instance, created on mount and destroyed on unmount. Re-created when `propertyKey` or `name` changes. */
  options?: FullOptions;
  /** Or an instance you created yourself; the provider never destroys it. */
  instance?: Instance;
  children?: ReactNode;
}

/**
 * Makes an SDK instance available to the hooks below. Safe in SSR: nothing is created on the
 * server, and hooks return their fallbacks until the instance exists in the browser.
 */
export function BivrothaProvider({ options, instance, children }: ProviderProps) {
  const [own, setOwn] = useState<Instance | null>(null);
  const key = options ? `${options.propertyKey}|${options.name ?? ""}` : "";
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-create only when the identity of the instance changes
  useEffect(() => {
    if (instance || !options) return;
    const i = createInstance(options);
    setOwn(i);
    return () => {
      i.destroy();
      setOwn(null);
    };
  }, [instance, key]);
  return createElement(
    Boot.Provider,
    { value: bootVariants(options) },
    createElement(Ctx.Provider, { value: instance ?? own }, children),
  );
}

/** The instance, or null before it exists (server render, first client render). */
export function useBivrotha<E extends EventMap = RegisteredEvents>(): Instance<E> | null {
  return useContext(Ctx) as Instance<E> | null;
}

function useReadable<T>(make: (i: Instance) => Readable<T>, initial: T, deps: unknown[]): T {
  const i = useContext(Ctx);
  const [v, setV] = useState<T>(initial);
  // biome-ignore lint/correctness/useExhaustiveDependencies: deps are the caller's store arguments
  const store = useMemo(() => (i ? make(i) : null), [i, ...deps]);
  useEffect(() => {
    if (!store) return;
    return store.subscribe(setV);
  }, [store]);
  return v;
}

/**
 * Flag variant; `fallback` until known and without personalization consent. Live when `pollMs` is
 * set. The key is checked against `Register["flags"]` when the app declares it. With `bootstrap`
 * the first render, on the server and in the browser, already shows the variant the server decided.
 */
export function useFlag(key: FlagKey, fallback = "control"): string {
  const boot = useContext(Boot);
  return useReadable((i) => flagStore(i, key, fallback), boot?.[key] ?? fallback, [key, fallback]);
}

/** Profile features matching glob patterns (default all); {} without personalization consent. */
export function useProfile(patterns: string[] = ["*"]): FeatureMap {
  const k = patterns.join("\u0000");
  return useReadable<FeatureMap>((i) => profileStore(i, patterns), {}, [k]);
}

/** Ranked items for this visitor; [] until loaded and without personalization consent. */
export function useRecommendations(o: RecommendOpts): RecItem[] {
  const k = JSON.stringify([o.candidateIds, o.limit, o.seenIds]);
  return useReadable<RecItem[]>((i) => recommendationsStore(i, o), [], [k]);
}

/**
 * Lookalike answer for this anonymous visitor (status, support, conversion, ...); null until loaded.
 * Browser keys may name only the current anonymous visitor; known users need a server key.
 */
export function useLookalike(
  context?: LookalikeContext,
  o?: LookalikeOpts,
): LookalikeResponse | null {
  const k = JSON.stringify([context, o]);
  return useReadable<LookalikeResponse | null>((i) => lookalikeStore(i, context, o), null, [k]);
}

/** Similarity of this visitor to a seed (`{ status, score, percentile }`); null until loaded. */
export function useLookalikeScore(
  seed: string,
  o?: Parameters<Instance["lookalikeScore"]>[1],
): LookalikeScoreResponse | null {
  const k = JSON.stringify([seed, o]);
  return useReadable<LookalikeScoreResponse | null>((i) => lookalikeScoreStore(i, seed, o), null, [
    k,
  ]);
}

const UNKNOWN: Record<Purpose, ConsentStatus> = {
  advertising: "unknown",
  analytics: "unknown",
  clean_room: "unknown",
  measurement: "unknown",
  messaging: "unknown",
  personalization: "unknown",
  recommendations: "unknown",
  research: "unknown",
  security: "unknown",
};
export const useConsent = (): Record<Purpose, ConsentStatus> =>
  useReadable((i) => consentStore(i), UNKNOWN, []);

/**
 * A stable `track` that is a no-op until the instance exists. Typed by the event map the app
 * declared in `Register` of `@bivrotha/sdk`, so no type parameter is needed.
 */
export function useTrack<E extends EventMap = RegisteredEvents>(): Instance<E>["track"] {
  const i = useContext(Ctx);
  return useMemo(() => {
    const t = (name: string, attrs?: Record<string, unknown>) => i?.track(name, attrs ?? {});
    return t as unknown as Instance<E>["track"];
  }, [i]);
}

/**
 * Tracks `page_view` each time `path` changes (and once for the first path). For routers whose
 * navigations the SDK cannot see through history.pushState; turn off `autocapture.pageView` then,
 * or each navigation counts twice. Pass the router's current path, e.g. `useRouter().asPath`.
 */
export function usePageView(path: string | null | undefined, attrs?: Record<string, unknown>) {
  const i = useContext(Ctx);
  const extra = JSON.stringify(attrs ?? {});
  useEffect(() => {
    if (!i || !path) return;
    const title = typeof document === "undefined" ? undefined : document.title;
    i.track("page_view", { path: path.split(/[?#]/)[0], title, ...JSON.parse(extra) });
  }, [i, path, extra]);
}

// ---- { data, status, error } reads (DX-32) ----

/** Every `*Result` hook takes `suspense`: throw the pending read to the nearest `<Suspense>`, and an error to the nearest error boundary. */
export interface SuspenseOption {
  suspense?: boolean;
}

/** Stores of suspense reads, per instance: the retry render must find the promise it threw. */
const suspended = new WeakMap<Instance, Map<string, ResultStore<never>>>();
const settled = new WeakSet<ResultStore<never>>();

function useResultStore<T, S extends ResultStore<T>>(
  name: string,
  args: unknown,
  make: (i: Instance) => S,
  initial: T,
  suspense: boolean | undefined,
): [Result<T>, S | null] {
  const i = useContext(Ctx);
  const k = `${name}\u0000${JSON.stringify(args)}`;
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key stands for the store arguments
  const store = useMemo(() => {
    if (!i) return null;
    if (!suspense) return make(i);
    let m = suspended.get(i);
    if (!m) {
      m = new Map();
      suspended.set(i, m);
    }
    let s = m.get(k) as S | undefined;
    if (!s) {
      s = make(i);
      m.set(k, s as unknown as ResultStore<never>);
    }
    return s;
  }, [i, k, suspense]);
  const [v, setV] = useState<Result<T>>({ data: initial, status: "idle" });
  useEffect(() => {
    if (!store) return;
    return store.subscribe(setV);
  }, [store]);
  if (!store) return [{ data: initial, status: "idle" }, null];
  if (suspense) {
    const pending = store.pending();
    const now = store.get();
    if (now.status === "ready" || now.status === "error") settled.add(store as never);
    if (now.status === "error") throw now.error;
    if (pending && !settled.has(store as never)) throw pending;
    return [now, store];
  }
  return [v, store];
}

/** The flag variant as `{ data, status, error }`; `data` is `fallback` until `ready` and without consent (no request then). */
export function useFlagResult(
  key: FlagKey,
  fallback = "control",
  o: SuspenseOption = {},
): Result<string> {
  return useResultStore(
    "flag",
    [key, fallback],
    (i) => flagResultStore(i, key, fallback),
    fallback,
    o.suspense,
  )[0];
}

/**
 * Typed flag value (boolean, number, string or JSON config) as `{ data, status, error }`; `data`
 * is `fallback` until `ready`, without personalization consent (ready, no request), for an unknown
 * flag and for a value of another type.
 */
export function useFlagValueResult<T>(
  key: string,
  fallback: T,
  o: FlagOptions & SuspenseOption = {},
): Result<T> {
  const { suspense, ...flagOptions } = o;
  return useResultStore(
    "flagValue",
    [key, fallback, flagOptions],
    (i) => flagValueStore<T>(i, key, fallback, flagOptions),
    fallback,
    suspense,
  )[0];
}

/** The typed flag value itself: `fallback` until known and without consent. */
export function useFlagValue<T>(key: string, fallback: T, o?: FlagOptions): T {
  return useFlagValueResult(key, fallback, o).data;
}

/** Profile features as `{ data, status, error }`; `{}` without personalization consent. */
export function useProfileResult(
  patterns: string[] = ["*"],
  o: SuspenseOption = {},
): Result<FeatureMap> {
  return useResultStore<FeatureMap, ResultStore<FeatureMap>>(
    "profile",
    patterns,
    (i) => profileResultStore(i, patterns),
    {},
    o.suspense,
  )[0];
}

/** Ranked items as `{ data, status, error }`; `[]` without personalization consent. */
export function useRecommendationsResult(
  o: RecommendOpts,
  s: SuspenseOption = {},
): Result<RecItem[]> {
  return useResultStore<RecItem[], ResultStore<RecItem[]>>(
    "recommendations",
    [o.candidateIds, o.limit, o.seenIds],
    (i) => recommendationsResultStore(i, o),
    [],
    s.suspense,
  )[0];
}

/** In-app messages the visitor has not read, as `{ data, status, error }`, with `markRead` and `refresh`. */
export function useMessages(o: { limit?: number } & SuspenseOption = {}): Result<InAppMessage[]> & {
  markRead(ids: string[]): Promise<void>;
  refresh(): Promise<void>;
} {
  const { suspense, ...rest } = o;
  const [r, s] = useResultStore<InAppMessage[], ReturnType<typeof messagesStore>>(
    "messages",
    rest,
    (i) => messagesStore(i, rest),
    [],
    suspense,
  );
  const none = Promise.resolve();
  return {
    ...r,
    markRead: (ids) => s?.markRead(ids) ?? none,
    refresh: () => s?.refresh() ?? none,
  };
}

/** The visitor's stated preferences as `{ data, status, error }`; writes read again. */
export function usePreferences(o: SuspenseOption = {}): Result<Record<string, unknown> | null> & {
  set(values: Record<string, unknown>): Promise<void>;
  clear(): Promise<void>;
  notInterested(ids: string | string[]): Promise<void>;
  hideBrand(brands: string | string[]): Promise<void>;
  refresh(): Promise<void>;
} {
  const [r, s] = useResultStore<
    Record<string, unknown> | null,
    ReturnType<typeof preferencesStore>
  >("preferences", null, (i) => preferencesStore(i), null, o.suspense);
  const none = Promise.resolve();
  return {
    ...r,
    set: (values) => s?.set(values) ?? none,
    clear: () => s?.clear() ?? none,
    notInterested: (ids) => s?.notInterested(ids) ?? none,
    hideBrand: (brands) => s?.hideBrand(brands) ?? none,
    refresh: () => s?.refresh() ?? none,
  };
}
