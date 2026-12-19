import {
  type ConsentStatus,
  createInstance,
  type EventMap,
  type FeatureMap,
  type FlagKey,
  type FullOptions,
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
  flagStore,
  lookalikeScoreStore,
  lookalikeStore,
  profileStore,
  type Readable,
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

export type { FullOptions, Instance, RecItems, RemovedItem } from "@bivrotha/sdk";
export { BivrothaError } from "@bivrotha/sdk";

const Ctx = createContext<Instance | null>(null);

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
  return createElement(Ctx.Provider, { value: instance ?? own }, children);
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
 * set. The key is checked against `Register["flags"]` when the app declares it.
 */
export const useFlag = (key: FlagKey, fallback = "control"): string =>
  useReadable((i) => flagStore(i, key, fallback), fallback, [key, fallback]);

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
  return useReadable<LookalikeScoreResponse | null>(
    (i) => lookalikeScoreStore(i, seed, o),
    null,
    [k],
  );
}

const UNKNOWN: Record<Purpose, ConsentStatus> = {
  advertising: "unknown",
  analytics: "unknown",
  clean_room: "unknown",
  measurement: "unknown",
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
