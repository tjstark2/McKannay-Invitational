// Tiny shared registry so full-screen overlays (post-round awards, voting
// reveal) can tell the guided tour to wait its turn. Without this the tour
// spotlights render on top of the awards screen, which is what Wade hit:
// tour boxes floating over a "Match 2 Awards" background.

const open = new Set<string>();
const EVENT = "tb-overlay-change";

export function setOverlayOpen(key: string, isOpen: boolean) {
  const had = open.has(key);
  if (isOpen) open.add(key);
  else open.delete(key);
  if (had !== isOpen && typeof window !== "undefined") {
    window.dispatchEvent(new Event(EVENT));
  }
}

export function isOverlayOpen(key: string): boolean {
  return open.has(key);
}

/** Calls `fn` whenever any overlay opens or closes. Returns a cleanup. */
export function onOverlayChange(fn: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(EVENT, fn);
  return () => window.removeEventListener(EVENT, fn);
}

/** True when any overlay other than `key` is up. */
export function isOtherOverlayOpen(key: string): boolean {
  for (const k of open) if (k !== key) return true;
  return false;
}

export function isAnyOverlayOpen(): boolean {
  return open.size > 0;
}

/** Runs `fn` as soon as nothing is covering the screen. Returns a cleanup. */
export function whenOverlaysClear(fn: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  if (!isAnyOverlayOpen()) {
    fn();
    return () => {};
  }
  const handler = () => {
    if (!isAnyOverlayOpen()) {
      window.removeEventListener(EVENT, handler);
      fn();
    }
  };
  window.addEventListener(EVENT, handler);
  return () => window.removeEventListener(EVENT, handler);
}
