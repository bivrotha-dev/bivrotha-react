import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BivrothaProvider } from "../src/client";
import { ConsentGate, TrackClick, TrackView } from "../src/components";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => vi.unstubAllGlobals());

function client(state: Record<string, string>) {
  const subs = new Set<(v: unknown) => void>();
  return {
    track: vi.fn(),
    consentState: () => state,
    on: (e: string, fn: (v: unknown) => void) => {
      if (e === "consent") subs.add(fn);
      return () => subs.delete(fn);
    },
    set(next: Record<string, string>) {
      for (const f of subs) f(next);
    },
  };
}
async function mount(c: ReturnType<typeof client>, ...kids: ReturnType<typeof createElement>[]) {
  const div = document.createElement("div");
  await act(async () =>
    createRoot(div).render(createElement(BivrothaProvider, { client: c as never }, ...kids)),
  );
  return div;
}

describe("ConsentGate", () => {
  it("shows children only for a granted purpose, and follows changes", async () => {
    const c = client({ advertising: "denied" });
    const div = await mount(
      c,
      createElement(ConsentGate, { purpose: "advertising", fallback: "no" }, "ads"),
    );
    expect(div.textContent).toBe("no");
    await act(async () => c.set({ advertising: "granted" }));
    expect(div.textContent).toBe("ads");
  });
  it("shows nothing for an unknown purpose", async () => {
    const div = await mount(client({}), createElement(ConsentGate, { purpose: "analytics" }, "x"));
    expect(div.textContent).toBe("");
  });
});

describe("TrackClick", () => {
  it("tracks a click on a child and leaves the child's handler alone", async () => {
    const c = client({});
    const own = vi.fn();
    const div = await mount(
      c,
      createElement(
        TrackClick,
        { event: "cta", props: { where: "hero" } },
        createElement("button", { type: "button", onClick: own }, "go"),
      ),
    );
    await act(async () =>
      div.querySelector("button")?.dispatchEvent(new MouseEvent("click", { bubbles: true })),
    );
    expect(c.track).toHaveBeenCalledWith("cta", { where: "hero" });
    expect(own).toHaveBeenCalled();
  });
});

describe("TrackView", () => {
  it("tracks once when the wrapper is on screen", async () => {
    let cb: IntersectionObserverCallback = () => {};
    const disconnect = vi.fn();
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(f: IntersectionObserverCallback) {
          cb = f;
        }
        observe() {}
        disconnect = disconnect;
      },
    );
    const c = client({});
    await mount(c, createElement(TrackView, { event: "seen", props: { id: 1 } }, "x"));
    cb([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver);
    expect(c.track).not.toHaveBeenCalled();
    cb([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
    expect(c.track).toHaveBeenCalledWith("seen", { id: 1 });
    expect(disconnect).toHaveBeenCalled();
  });
});
