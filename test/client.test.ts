// DX-47: the hooks of `@bivrotha/react/client` run on any BivrothaClient: a browser instance and the
// real React Native client (over a fake fetch and in-memory storage), with no adapter between.

import { readFileSync } from "node:fs";
import { Bivrotha as NativeClient, type Storage } from "@bivrotha/react-native";
import { createInstance } from "@bivrotha/sdk";
import { act, createElement, type ReactElement, useState } from "react";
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

const instances: Array<{ destroy(): void }> = [];

async function browserClient() {
  const e = edge();
  vi.stubGlobal("fetch", e.fetchImpl);
  const client = createInstance({ propertyKey: "pk", remoteConfig: false, fetch: e.fetchImpl });
  instances.push(client); // an instance claims its name until destroyed
  await client.ready(); // the client proper loads after start: reads and consent changes need it
  return { client, ...e };
}

const tick = () => act(async () => await new Promise((r) => setTimeout(r, 20)));

async function mount(client: BivrothaClient, probe: ReactElement) {
  const div = document.createElement("div");
  const root = createRoot(div);
  await act(async () => root.render(createElement(BivrothaProvider, { client }, probe)));
  return root;
}

// The probes are components of their own: a hook may only be called from a component or a hook.
function FlagProbe({ seen, fallback }: { seen: string[]; fallback: string }) {
  seen.push(useFlag("checkout_v2", fallback));
  return null;
}
function RecommendationsProbe({ seen }: { seen: unknown[] }) {
  seen.push(useRecommendations({ candidateIds: ["l_1", "l_2"] }).map((i) => i.id));
  return null;
}
function ValuesProbe({ seen }: { seen: Record<string, unknown> }) {
  seen.consent = useConsent();
  seen.value = useFlagValue("limit", 5);
  seen.profile = useProfile();
  return null;
}
type SetPath = (p: string | null, s?: string[]) => void;
function ScreenProbe({ expose }: { expose: (set: SetPath) => void }) {
  const [at, setAt] = useState<[string | null, string[] | undefined]>([null, undefined]);
  expose((p, s) => setAt([p, s]));
  useScreenTracking(at[0], at[1], { source: "router" });
  return null;
}

afterEach(() => {
  for (const i of instances.splice(0)) i.destroy();
  localStorage.clear(); // the SDK keeps its ids and answers there: each test starts as a new visitor
  vi.unstubAllGlobals();
});

describe.each([
  // The browser SDK asks for recommendations without a subject too (the edge reads the consent
  // purposes sent along and answers a non-personalized list); the React Native client does not.
  ["a browser instance", browserClient, true],
  ["the React Native client", nativeClient, false],
] as const)("hooks on %s", (_name, make, asksWithoutConsent) => {
  it("useFlag moves fallback -> variant after personalization is granted and back after revoke", async () => {
    const { client, asked } = await make();
    const seen: string[] = [];
    const root = await mount(client, createElement(FlagProbe, { seen, fallback: "control" }));
    await tick();
    // The flag document may be read before consent: a flag with purpose "necessary" needs none
    // (AJ-67). This flag is a personalization one, so it still answers its fallback.
    expect(seen.at(-1)).toBe("control");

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
    const { client, asked } = await make();
    const seen: unknown[] = [];
    const root = await mount(client, createElement(RecommendationsProbe, { seen }));
    await tick();
    if (!asksWithoutConsent) {
      expect(seen.at(-1)).toEqual([]);
      expect(asked("/v1/recommend")).toHaveLength(0);
    }
    await act(async () => void (await client.setConsent(["analytics", "personalization"])));
    // the request and its answer take a few turns of the event loop: wait for them, not for a fixed time
    for (let i = 0; i < 100 && String(seen.at(-1)) !== "l_2"; i++) await tick();
    expect(asked("/v1/recommend").length).toBeGreaterThan(0);
    expect(seen.at(-1)).toEqual(["l_2"]);
    await act(async () => root.unmount());
  });

  it("useConsent follows setConsent; useFlagValue and useProfile answer their fallbacks without consent", async () => {
    const { client } = await make();
    const seen: Record<string, unknown> = {};
    const root = await mount(client, createElement(ValuesProbe, { seen }));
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
    let set: SetPath = () => {};
    const probe = createElement(ScreenProbe, {
      expose: (f) => {
        set = f;
      },
    });
    const div = document.createElement("div");
    const root = createRoot(div);
    await act(async () =>
      root.render(
        createElement(BivrothaProvider, { client: client as unknown as BivrothaClient }, probe),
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
    const div = document.createElement("div");
    const root = createRoot(div);
    await act(async () =>
      root.render(
        createElement(WebProvider, { client }, createElement(FlagProbe, { seen, fallback: "off" })),
      ),
    );
    expect(seen.at(-1)).toBe("off");
    await act(async () => root.unmount());
  });
});

describe("the client entry brings no browser SDK", () => {
  // Paths relative to the package (vitest runs there): under happy-dom `import.meta.url` is not a file URL.
  it("dist/client.js has no @bivrotha/sdk string", () => {
    expect(readFileSync("dist/client.js", "utf8")).not.toContain("@bivrotha/sdk");
  });
  it("src/client.ts imports no Bivrotha package", () => {
    const src = readFileSync("src/client.ts", "utf8");
    expect(src).not.toMatch(/from "@bivrotha\//);
  });
});
