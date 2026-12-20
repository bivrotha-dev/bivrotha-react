// Hooks for any Bivrotha client (DX-47): the browser instance, the React Native client and a Node
// client bound to a visitor are all a `BivrothaClient` (sdk/client-interface.ts, copied to
// ./client.gen.ts), and nothing here imports a Bivrotha SDK package, so a React Native bundle takes
// no browser code. Import it as `@bivrotha/react/client`; the root entry re-exports all of it and adds
// the web layer (a provider that creates the instance, page views, loading and error states).
import {
  createContext,
  createElement,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type {
  AnyEvents,
  Attrs,
  BivrothaClient,
  ClientFlagOptions,
  ConsentStatus,
  EventMap,
  Purpose,
  RecItem,
  RecommendOpts,
} from "./client.gen";

export type { BivrothaClient, ConsentStatus, Purpose, RecItem, RecommendOpts } from "./client.gen";

/** The client the hooks read from; null until there is one (server render, first client render). */
export const ClientContext = createContext<BivrothaClient | null>(null);
/** What the server decided for this visitor (`variants` of a flag bootstrap): shown by the first render. */
export const BootstrapContext = createContext<Record<string, string> | undefined>(undefined);

export interface ClientProviderProps {
  /** The client you created: a browser instance, a React Native client, ... The provider never destroys it. */
  client: BivrothaClient;
  children?: ReactNode;
}

/** Makes `client` available to the hooks below. */
export function BivrothaProvider({ client, children }: ClientProviderProps) {
  return createElement(ClientContext.Provider, { value: client }, children);
}

/** The client, or null before it exists. */
export function useBivrotha<C extends BivrothaClient = BivrothaClient>(): C | null {
  return useContext(ClientContext) as C | null;
}

/** What a client may add to the contract: a read that answers without waiting. */
interface SyncReads {
  flagSync?(key: string, o?: { fallback?: string }): string;
}
/** Reads only some clients have (the browser's and Node's lookalike). */
interface LookalikeReads {
  lookalike?(context?: Attrs, o?: Attrs): Promise<unknown>;
  lookalikeScore?(seed: string, o?: Attrs): Promise<unknown>;
  /** The browser instance's older name for `consentState`. */
  consent?: unknown;
}

/**
 * A value that follows the client: `start` runs when the client exists (and again when `deps`
 * change), sets the value through `set` and returns the cleanup. Until then, and without a client,
 * the value is `initial`.
 */
function useReadable<T>(
  initial: T,
  start: (c: BivrothaClient, set: (v: T) => void) => () => void,
  deps: unknown[],
): T {
  const c = useContext(ClientContext);
  const [v, setV] = useState<T>(initial);
  // biome-ignore lint/correctness/useExhaustiveDependencies: deps are the caller's read arguments
  useEffect(() => {
    if (!c) return;
    return start(c, setV);
  }, [c, ...deps]);
  return v;
}

/** `read` now, again on each of `events`; the cleanup unsubscribes. */
function follow(
  c: BivrothaClient,
  events: Array<"consent" | "flags" | "profile">,
  read: () => void,
): () => void {
  read();
  const offs = events.map((e) => c.on(e, read));
  return () => {
    for (const off of offs) off();
  };
}

/**
 * Flag variant; `fallback` until known and without personalization consent. With a bootstrap (the
 * variants the server decided) the first render, on the server and in the browser, already shows it.
 */
export function useFlag(key: string, fallback = "control"): string {
  const boot = useContext(BootstrapContext);
  return useReadable(
    boot?.[key] ?? fallback,
    (c, set) => {
      // the variant already held in memory first, for a client that has one: the first paint is right
      set((c as SyncReads).flagSync?.(key, { fallback }) ?? fallback);
      const read = () => void c.flag(key, { fallback }).then(set, () => set(fallback));
      read();
      const off1 = c.on("flags", (all) => set(all[key] ?? fallback));
      const off2 = c.on("consent", read);
      return () => {
        off1();
        off2();
      };
    },
    [key, fallback],
  );
}

/** Typed flag value (boolean, number, string or JSON); `fallback` until known and without consent. */
export function useFlagValue<T>(key: string, fallback: T, o?: ClientFlagOptions): T {
  const k = JSON.stringify([fallback, o]);
  return useReadable<T>(
    fallback,
    (c, set) =>
      follow(c, ["flags", "consent"], () => {
        void c.flagValue(key, fallback, o).then(set, () => set(fallback));
      }),
    [key, k],
  );
}

/** Profile features matching glob patterns (default all); {} without personalization consent. */
export function useProfile(patterns: string[] = ["*"]): Record<string, unknown> {
  const k = patterns.join("\u0000");
  return useReadable<Record<string, unknown>>(
    {},
    (c, set) =>
      follow(c, ["profile", "consent"], () => {
        void c.features(patterns).then(set, () => set({}));
      }),
    [k],
  );
}

/** Ranked items for this visitor; [] until loaded and without personalization consent. */
export function useRecommendations(o: RecommendOpts): RecItem[] {
  const k = JSON.stringify([o.candidateIds, o.limit, o.seenIds]);
  return useReadable<RecItem[]>(
    [],
    (c, set) =>
      follow(c, ["consent"], () => {
        void c.recommend(o).then(set, () => set([]));
      }),
    [k],
  );
}

/**
 * Lookalike answer (status, support, conversion, ...); null until loaded, and for a client that
 * has no lookalike read. Browser keys may name only the current anonymous visitor.
 */
export function useLookalike<R = unknown>(context?: Attrs, o?: Attrs): R | null {
  const k = JSON.stringify([context, o]);
  return useReadable<R | null>(
    null,
    (c, set) => {
      const l = (c as LookalikeReads).lookalike;
      if (!l) return () => {};
      return follow(c, ["consent"], () => {
        void l.call(c, context, o).then(
          (r) => set(r as R),
          () => set(null),
        );
      });
    },
    [k],
  );
}

/** Similarity of this visitor to a seed (`{ status, score, percentile }`); null until loaded. */
export function useLookalikeScore<R = unknown>(seed: string, o?: Attrs): R | null {
  const k = JSON.stringify([seed, o]);
  return useReadable<R | null>(
    null,
    (c, set) => {
      const l = (c as LookalikeReads).lookalikeScore;
      if (!l) return () => {};
      return follow(c, ["consent"], () => {
        void l.call(c, seed, o).then(
          (r) => set(r as R),
          () => set(null),
        );
      });
    },
    [k],
  );
}

const UNKNOWN: Partial<Record<Purpose, ConsentStatus>> = {};

/** The answer per purpose; follows every consent change. A purpose the client cannot answer for is absent. */
export function useConsent(): Partial<Record<Purpose, ConsentStatus>> {
  return useReadable(
    UNKNOWN,
    (c, set) => {
      // `consent()` is the older name of the browser instance for `consentState()`
      const old = (c as LookalikeReads).consent;
      const now = () =>
        typeof c.consentState === "function"
          ? c.consentState()
          : typeof old === "function"
            ? (old.call(c) as Partial<Record<Purpose, ConsentStatus>>)
            : UNKNOWN;
      set(now());
      return c.on("consent", set);
    },
    [],
  );
}

/** A stable `track` that does nothing until a client exists. */
export function useTrack<E extends EventMap = AnyEvents>(): BivrothaClient<E>["track"] {
  const c = useContext(ClientContext);
  return useMemo(() => {
    const t = (name: string, attrs?: Attrs, opts?: unknown) =>
      opts === undefined ? c?.track(name, attrs ?? {}) : c?.track(name, attrs ?? {}, opts as never);
    return t as unknown as BivrothaClient<E>["track"];
  }, [c]);
}

/**
 * @since unreleased
 *
 * Screen views for a file-based router, without importing one: call it in the root layout with the
 * router's own hooks, `useScreenTracking(usePathname(), useSegments())`. It sends one `screen` per
 * change through the client's optional `screen()`: the name is the route pattern (`segments` joined
 * with "/", for example `(tabs)/listing/[id]`, so ids do not make a screen per item) and the
 * pathname without query or fragment goes along as `path`. Does nothing until a client exists, for
 * a client with no `screen()`, and while the pathname is null (the router is not ready).
 */
export function useScreenTracking(
  pathname: string | null | undefined,
  segments?: readonly string[],
  attrs?: Attrs,
): void {
  const c = useContext(ClientContext);
  const name = segments?.length ? segments.join("/") : undefined;
  const extra = attrs ? JSON.stringify(attrs) : undefined;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `name` and `extra` stand for segments and attrs
  useEffect(() => {
    if (!c?.screen || !pathname) return;
    const path = pathname.split(/[?#]/, 1)[0] ?? "";
    void c.screen(name ?? path, { ...(extra ? JSON.parse(extra) : {}), path });
  }, [c, pathname, name, extra]);
}
