import type { Instance } from "@bivrotha/sdk";
import { act, Component, createElement, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BivrothaProvider,
  useBivrotha,
  useConsent,
  useLookalike,
  useLookalikeScore,
  useMessages,
  usePageView,
  usePreferences,
  useProfile,
  useProfileResult,
  useRecommendations,
  useRecommendationsResult,
  useTrack,
} from "../src/index";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function fake() {
  const subs: Record<string, Set<(v: unknown) => void>> = {
    profile: new Set(),
    consent: new Set(),
  };
  const i = {
    track: vi.fn(),
    features: vi.fn(async () => ({ "affinity:commerce.travel": 0.9 })),
    recommend: vi.fn(async () => [{ id: "x", score: 1 }]),
    lookalike: vi.fn(async () => ({ status: "ok", support: 64 })),
    lookalikeScore: vi.fn(async () => ({ score: 0.8, percentile: 90 })),
    consent: () => ({ analytics: "granted", personalization: "granted" }),
    on: (e: string, fn: (v: unknown) => void) => {
      subs[e]?.add(fn);
      return () => subs[e]?.delete(fn);
    },
    emit: (e: string, v: unknown) => {
      for (const f of subs[e] ?? []) f(v);
    },
  };
  return i;
}

async function render(el: ReturnType<typeof createElement>) {
  const div = document.createElement("div");
  const root = createRoot(div);
  await act(async () => root.render(el));
  return { div, root };
}

afterEach(() => vi.unstubAllGlobals());

// an error boundary for the suspense-mode test
class Boundary extends Component<{ children?: unknown }, { e?: Error }> {
  state: { e?: Error } = {};
  static getDerivedStateFromError(e: Error) {
    return { e };
  }
  render() {
    return this.state.e
      ? createElement("span", null, `caught:${this.state.e.message}`)
      : (this.props.children as never);
  }
}

describe("hooks", () => {
  it("read profile, recommendations and consent from the instance", async () => {
    const i = fake();
    let seen: Record<string, unknown> = {};
    let track: ((n: string, a?: Record<string, unknown>) => void) | undefined;
    // biome-ignore lint/correctness/noComponentHookFactories: test probe captures this test's locals
    function Probe() {
      seen = {
        profile: useProfile(["affinity:*"]),
        recs: useRecommendations({ candidateIds: ["x", "y"] }),
        lookalike: useLookalike({ localHour: 9 }, { scope: "site" }),
        score: useLookalikeScore("best_customers"),
        consent: useConsent(),
        has: !!useBivrotha(),
      };
      track = useTrack();
      return null;
    }
    await render(
      createElement(BivrothaProvider, { instance: i as unknown as Instance }, createElement(Probe)),
    );
    expect(seen.profile).toEqual({ "affinity:commerce.travel": 0.9 });
    expect(seen.recs).toEqual([{ id: "x", score: 1 }]);
    expect(seen.lookalike).toEqual({ status: "ok", support: 64 });
    expect(i.lookalike).toHaveBeenCalledWith({ localHour: 9 }, { scope: "site" });
    expect(seen.score).toEqual({ score: 0.8, percentile: 90 });
    expect(i.lookalikeScore).toHaveBeenCalledWith("best_customers", undefined);
    // every purpose the instance does not report reads "unknown" (fail closed), so only the two held are granted
    expect(seen.consent).toMatchObject({ analytics: "granted", personalization: "granted" });
    const held = Object.values(seen.consent as Record<string, string>).filter(
      (s) => s !== "unknown",
    );
    expect(held).toHaveLength(2);
    expect(seen.has).toBe(true);

    track?.("signup", { plan: "pro" });
    expect(i.track).toHaveBeenCalledWith("signup", { plan: "pro" });
  });

  it("return fallbacks without a provider (server render, first paint)", async () => {
    let recs: unknown;
    // biome-ignore lint/correctness/noComponentHookFactories: test probe captures this test's locals
    function Probe() {
      recs = useRecommendations({ candidateIds: ["x"] });
      useTrack()("ignored"); // no-op, must not throw
      return null;
    }
    await render(createElement(Probe));
    expect(recs).toEqual([]);
  });

  it("creates and destroys its own instance from options", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}")),
    );
    let inst: Instance | null = null;
    // biome-ignore lint/correctness/noComponentHookFactories: test probe captures this test's locals
    function Probe() {
      inst = useBivrotha();
      return null;
    }
    const { root } = await render(
      createElement(
        BivrothaProvider,
        { options: { propertyKey: "pk_test", remoteConfig: false } },
        createElement(Probe),
      ),
    );
    expect(inst).not.toBeNull();
    await act(async () => root.unmount());
  });
  it("usePageView tracks once per path change, without the query string", async () => {
    const i = fake();
    // biome-ignore lint/correctness/noComponentHookFactories: test probe takes the path as a prop
    function Probe({ path }: { path: string }) {
      usePageView(path);
      return null;
    }
    const el = (path: string) =>
      createElement(
        BivrothaProvider,
        { instance: i as unknown as Instance },
        createElement(Probe, { path }),
      );
    const { root } = await render(el("/a?x=1"));
    await act(async () => root.render(el("/a?x=1")));
    await act(async () => root.render(el("/b#top")));
    const paths = i.track.mock.calls.map((c) => (c[1] as { path: string }).path);
    expect(paths).toEqual(["/a", "/b"]);
    expect(i.track.mock.calls[0]?.[0]).toBe("page_view");
  });
});

type Msg = { id: string; title: string };

function fakeResults(personalization = "granted") {
  const base = fake();
  let unread: Msg[] = [
    { id: "m1", title: "one" },
    { id: "m2", title: "two" },
  ];
  const i = {
    ...base,
    consent: () => ({ analytics: "granted", personalization }),
    messages: {
      list: vi.fn(async () => unread),
      markRead: vi.fn(async (ids: string[]) => {
        unread = unread.filter((m) => !ids.includes(m.id));
        return ids.length;
      }),
    },
    preferences: {
      get: vi.fn(async () => ({ size: "M" })),
      set: vi.fn(async () => null),
      clear: vi.fn(async () => ({})),
      notInterested: vi.fn(async () => null),
      hideBrand: vi.fn(async () => null),
    },
  };
  return i;
}

const provide = (i: unknown, child: ReturnType<typeof createElement>) =>
  createElement(BivrothaProvider, { instance: i as Instance }, child);

describe("result hooks (DX-32)", () => {
  it("useProfileResult and useRecommendationsResult share the result form", async () => {
    const i = fakeResults();
    let p: unknown;
    let rec: unknown;
    // biome-ignore lint/correctness/noComponentHookFactories: test probe captures this test's locals
    function Probe() {
      p = useProfileResult(["affinity:*"]);
      rec = useRecommendationsResult({ candidateIds: ["x"] });
      return null;
    }
    await render(provide(i, createElement(Probe)));
    expect(p).toMatchObject({ status: "ready", data: { "affinity:commerce.travel": 0.9 } });
    expect(rec).toMatchObject({ status: "ready", data: [{ id: "x", score: 1 }] });
  });

  it("useMessages().markRead writes then refreshes the list", async () => {
    const i = fakeResults();
    let m: ReturnType<typeof useMessages> | undefined;
    // biome-ignore lint/correctness/noComponentHookFactories: test probe captures this test's locals
    function Probe() {
      m = useMessages({ limit: 10 });
      return null;
    }
    await render(provide(i, createElement(Probe)));
    expect(m?.data.map((x) => x.id)).toEqual(["m1", "m2"]);
    await act(async () => m?.markRead(["m1"]));
    expect(i.messages.markRead).toHaveBeenCalledWith(["m1"]);
    expect(m?.data.map((x) => x.id)).toEqual(["m2"]);
    expect(i.messages.list).toHaveBeenCalledTimes(2);
  });

  it("usePreferences reads, and a write reads again", async () => {
    const i = fakeResults();
    let p: ReturnType<typeof usePreferences> | undefined;
    // biome-ignore lint/correctness/noComponentHookFactories: test probe captures this test's locals
    function Probe() {
      p = usePreferences();
      return null;
    }
    await render(provide(i, createElement(Probe)));
    expect(p?.data).toEqual({ size: "M" });
    await act(async () => p?.set({ size: "L" }));
    expect(i.preferences.set).toHaveBeenCalledWith({ size: "L" });
    expect(i.preferences.get).toHaveBeenCalledTimes(2);
  });

  it("suspense mode suspends, then renders the data", async () => {
    const i = fakeResults();
    let release: (v: unknown) => void = () => {};
    i.features.mockImplementation(() => new Promise((r) => (release = r)) as never);
    // biome-ignore lint/correctness/noComponentHookFactories: test probe captures this test's locals
    function Probe() {
      const r = useProfileResult(["cfg"], { suspense: true });
      return createElement("span", null, `${r.status}:${JSON.stringify(r.data)}`);
    }
    const { div } = await render(
      provide(i, createElement(Suspense, { fallback: "wait" }, createElement(Probe))),
    );
    expect(div.textContent).toBe("wait");
    await act(async () => release({ steps: 9 }));
    expect(div.textContent).toBe('ready:{"steps":9}');
    expect(i.features).toHaveBeenCalledTimes(1);
  });

  it("suspense mode throws the error to an error boundary", async () => {
    const i = fakeResults();
    i.features.mockRejectedValue(new Error("nope"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    // biome-ignore lint/correctness/noComponentHookFactories: test probe captures this test's locals
    function Probe() {
      useProfileResult(["cfg"], { suspense: true });
      return createElement("span", null, "ok");
    }
    const { div } = await render(
      provide(
        i,
        createElement(
          Boundary,
          null,
          createElement(Suspense, { fallback: "wait" }, createElement(Probe)),
        ),
      ),
    );
    expect(div.textContent).toBe("caught:nope");
  });
});
