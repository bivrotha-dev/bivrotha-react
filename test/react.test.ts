import type { Instance } from "@bivrotha/sdk";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BivrothaProvider,
  useBivrotha,
  useConsent,
  useFlag,
  useLookalike,
  useLookalikeScore,
  usePageView,
  useProfile,
  useRecommendations,
  useTrack,
} from "../src/index";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function fake() {
  const subs: Record<string, Set<(v: unknown) => void>> = {
    flags: new Set(),
    profile: new Set(),
    consent: new Set(),
  };
  const i = {
    track: vi.fn(),
    flag: vi.fn(async (_k: string, o?: { fallback?: string }) => (o ? "b" : "control")),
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

describe("hooks", () => {
  it("read flags, profile, recommendations and consent from the instance", async () => {
    const i = fake();
    let seen: Record<string, unknown> = {};
    let track: ((n: string, a?: Record<string, unknown>) => void) | undefined;
    // biome-ignore lint/correctness/noComponentHookFactories: test probe captures this test's locals
    function Probe() {
      seen = {
        flag: useFlag("checkout"),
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
    expect(seen.flag).toBe("b");
    expect(seen.profile).toEqual({ "affinity:commerce.travel": 0.9 });
    expect(seen.recs).toEqual([{ id: "x", score: 1 }]);
    expect(seen.lookalike).toEqual({ status: "ok", support: 64 });
    expect(i.lookalike).toHaveBeenCalledWith({ localHour: 9 }, { scope: "site" });
    expect(seen.score).toEqual({ score: 0.8, percentile: 90 });
    expect(i.lookalikeScore).toHaveBeenCalledWith("best_customers", undefined);
    expect(seen.consent).toEqual({ analytics: "granted", personalization: "granted" });
    expect(seen.has).toBe(true);

    await act(async () => i.emit("flags", { checkout: "c" }));
    expect(seen.flag).toBe("c");
    track?.("signup", { plan: "pro" });
    expect(i.track).toHaveBeenCalledWith("signup", { plan: "pro" });
  });

  it("return fallbacks without a provider (server render, first paint)", async () => {
    let flag = "";
    let recs: unknown;
    // biome-ignore lint/correctness/noComponentHookFactories: test probe captures this test's locals
    function Probe() {
      flag = useFlag("checkout", "off");
      recs = useRecommendations({ candidateIds: ["x"] });
      useTrack()("ignored"); // no-op, must not throw
      return null;
    }
    await render(createElement(Probe));
    expect(flag).toBe("off");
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
