// `@bivrotha/react/components`: the three components most apps write themselves. Import only what you
// use; nothing here runs on the server beyond rendering.
import { createElement, type ReactNode, useEffect, useRef } from "react";
import { type ConsentStatus, type Purpose, useConsent, useTrack } from "./client.js";

type Attrs = Record<string, unknown>;
interface Wrapper {
  /** The element that wraps the children. Default `div`. */
  as?: string;
  className?: string;
  children?: ReactNode;
}

/** Children only while `purpose` is granted (fail closed: unknown and denied show `fallback`, default nothing). */
export function ConsentGate({
  purpose,
  fallback = null,
  children,
}: {
  purpose: Purpose;
  fallback?: ReactNode;
  children?: ReactNode;
}): ReactNode {
  const s: ConsentStatus | undefined = useConsent()[purpose];
  return s === "granted" ? children : fallback;
}

/** `track(event, props)` once when at least `threshold` (default 0.5) of the wrapper is on screen; again only if `once` is false and it leaves and returns. */
export function TrackView({
  event,
  props,
  threshold = 0.5,
  once = true,
  as = "div",
  className,
  children,
}: Wrapper & { event: string; props?: Attrs; threshold?: number; once?: boolean }): ReactNode {
  const track = useTrack();
  const el = useRef<Element | null>(null);
  const latest = useRef({ event, props });
  latest.current = { event, props };
  useEffect(() => {
    const node = el.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (es) => {
        for (const e of es) {
          if (!e.isIntersecting) continue;
          track(latest.current.event, latest.current.props ?? {});
          if (once) io.disconnect();
        }
      },
      { threshold },
    );
    io.observe(node);
    return () => io.disconnect();
  }, [track, threshold, once]);
  return createElement(as, { ref: el, className }, children);
}

/** `track(event, props)` when anything inside is clicked; the children's own handlers still run. */
export function TrackClick({
  event,
  props,
  as = "div",
  className,
  children,
}: Wrapper & { event: string; props?: Attrs }): ReactNode {
  const track = useTrack();
  return createElement(
    as,
    { className, onClickCapture: () => track(event, props ?? {}) },
    children,
  );
}
