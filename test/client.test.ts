// DX-47: the hooks of `@bivrotha/react/client` run on any BivrothaClient: a browser instance and the
// real React Native client (over a fake fetch and in-memory storage), with no adapter between.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Bivrotha as NativeClient, type Storage } from "@bivrotha/react-native";
import { createInstance } from "@bivrotha/sdk";
import { act, createElement, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type BivrothaClient,
  BivrothaProvider,
  useConsent,
  useFlag,
  useFlagValue,
  useProfile,
  useRecommendations,
  useScreenTracking,
} from "../src/client";
import { BivrothaProvider as WebProvider } from "../src/index";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const hero = {
  key: "checkout_v2",
  enabled: true,
  default_variant: "control",
  variants: [{ key: "b", weight: 1 }],
};

/** Serves the flag document and a recommend answer; remembers every URL asked. */
function edge() {
  const urls: string[] = [];
  const fetchImpl: typeof fetch = async (u) => {
    const url = String(u);
    urls.push(url);
    if (url.includes("/v1/flags")) return new Response(JSON.stringify({ flags: [hero] }));
    if (url.includes("/v1/recommend"))
      return new Response(JSON.stringify({ items: [{ id: "l_2", score: 1 }] }));
    if (url.includes("/v1/profiles"))
      return new Response(JSON.stringify({ features: [{ key: "intent", value: 2 }] }));
    return new Response("{}", { status: 202 });
  };
  return { urls, fetchImpl, asked: (part: string) => urls.filter((u) => u.includes(part)) };
}

function memory(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: async (k) => m.get(k) ?? null,
    setItem: async (k, v) => void m.set(k, v),
    removeItem: async (k) => void m.delete(k),
  };
}

function nativeClient() {
  const e = edge();
  const client = new NativeClient({
    propertyKey: "bvp_x",
    storage: memory(),
    fetch: e.fetchImpl,
    remoteConfig: false,
    logger: { error() {}, warn() {}, info() {}, debug() {} },
  });
  return { client, ...e };
}

function browserClient() {
  const e = edge();
  vi.stubGlobal("fetch", e.fetchImpl);
  const client = createInstance({ propertyKey: "pk", remoteConfig: false });
  return { client, ...e };
}

const tick = () => act(async () => await new Promise((r) => setTimeout(r, 20)));

async function mount(client: BivrothaClient, probe: () => null) {
  const div = document.createElement("div");
  const root = createRoot(div);
  await act(async () =>
    root.render(createElement(BivrothaProvider, { client }, createElement(probe))),
  );
  return root;
}

afterEach(() => vi.unstubAllGlobals());

describe.each([
  ["a browser instance", browserClient],
  ["the React Native client", nativeClient],
] as const)("hooks on %s", (_name, make) => {
  it("useFlag moves fallback -> variant after personalization is granted and back after revoke", async () => {
    const { client, asked } = make();
    const seen: string[] = [];
    function Probe() {
      seen.push(useFlag("checkout_v2", "control"));
      return null;
    }
    const root = await mount(client, Probe);
    await tick();
    expect(seen.at(-1)).toBe("control");
    expect(asked("/v1/flags")).toHaveLength(0);

    await act(async () => void (await client.setConsent(["analytics", "personalization"])));
    await tick();
    expect(seen.at(-1)).toBe("b");
    expect(asked("/v1/flags").length).toBeGreaterThan(0);

    await act(async () => void (await client.setConsent(["analytics"])));
    await tick();
    expect(seen.at(-1)).toBe("control");
    await act(async () => root.unmount());
  });

  it("useRecommendations is [] with no request before consent, then the ranked items", async () => {
    const { client, asked } = make();
    const seen: unknown[] = [];
    function Probe() {
      seen.push(useRecommendations({ candidateIds: ["l_1", "l_2"] }).map((i) => i.id));
      return null;
    }
    const root = await mount(client, Probe);
    await tick();
    expect(seen.at(-1)).toEqual([]);
    expect(asked("/v1/recommend")).toHaveLength(0);
    await act(async () => void (await client.setConsent(["analytics", "personalization"])));
    await tick();
    expect(asked("/v1/recommend").length).toBeGreaterThan(0);
    expect(seen.at(-1)).toEqual(["l_2"]);
    await act(async () => root.unmount());
  });

  it("useConsent follows setConsent; useFlagValue and useProfile answer their fallbacks without consent", async () => {
    const { client } = make();
    const seen: Record<string, unknown> = {};
    function Probe() {
      seen.consent = useConsent();
      seen.value = useFlagValue("limit", 5);
      seen.profile = useProfile();
      return null;
    }
    const root = await mount(client, Probe);
    await tick();
    expect(seen.value).toBe(5);
    expect(seen.profile).toEqual({});
    await act(async () => void (await client.setConsent(["analytics", "personalization"])));
    await tick();
    expect((seen.consent as Record<string, string>).personalization).toBe("granted");
    await act(async () => root.unmount());
  });
});

describe("useScreenTracking", () => {
  it("sends the route pattern with the path once per navigation, and nothing without a pathname", async () => {
    const seen: [string, Record<string, unknown> | undefined][] = [];
    const client = { screen: (n: string, a?: Record<string, unknown>) => void seen.push([n, a]) };
    let set: (p: string | null, s?: string[]) => void = () => {};
    function Probe() {
      const [at, setAt] = useState<[string | null, string[]?]>([null]);
      set = (p, s) => setAt([p, s]);
      useScreenTracking(at[0], at[1], { source: "router" });
      return null;
    }
    const div = document.createElement("div");
    const root = createRoot(div);
    await act(async () =>
      root.render(
        createElement(
          BivrothaProvider,
          { client: client as unknown as BivrothaClient },
          createElement(Probe),
        ),
      ),
    );
    expect(seen).toEqual([]);
    await act(async () => set("/", ["(tabs)", "index"]));
    await act(async () => set("/listing/42?ref=a#top", ["(tabs)", "listing", "[id]"]));
    await act(async () => set("/listing/42?ref=a#top", ["(tabs)", "listing", "[id]"]));
    await act(async () => set("/listing/43", ["(tabs)", "listing", "[id]"]));
    await act(async () => set("/about"));
    expect(seen).toEqual([
      ["(tabs)/index", { source: "router", path: "/" }],
      ["(tabs)/listing/[id]", { source: "router", path: "/listing/42" }],
      ["(tabs)/listing/[id]", { source: "router", path: "/listing/43" }],
      ["/about", { source: "router", path: "/about" }],
    ]);
    await act(async () => root.unmount());
  });
});

describe("the web provider", () => {
  it("also takes a client, next to options and instance", async () => {
    const { client } = nativeClient();
    const seen: string[] = [];
    function Probe() {
      seen.push(useFlag("checkout_v2", "off"));
      return null;
    }
    const div = document.createElement("div");
    const root = createRoot(div);
    await act(async () =>
      root.render(createElement(WebProvider, { client }, createElement(Probe))),
    );
    expect(seen.at(-1)).toBe("off");
    await act(async () => root.unmount());
  });
});

describe("the client entry brings no browser SDK", () => {
  const dist = fileURLToPath(new URL("../dist/client.js", import.meta.url));
  it("dist/client.js has no @bivrotha/sdk string", () => {
    expect(readFileSync(dist, "utf8")).not.toContain("@bivrotha/sdk");
  });
  it("src/client.ts imports no Bivrotha package", () => {
    const src = readFileSync(fileURLToPath(new URL("../src/client.ts", import.meta.url)), "utf8");
    expect(src).not.toMatch(/from "@bivrotha\//);
  });
});
