"use client";

// Crash reports. When something breaks on someone's phone, the browser now
// tells the server, which writes it to `error_log` in Supabase - so a bug on
// the course shows up in a table instead of in a text three days later.
// No new dependency: a fetch and a table.

const sent = new Set<string>();
const MAX_PER_VISIT = 20;

export function reportError(err: unknown, where = "client", extra?: Record<string, unknown>): void {
  if (typeof window === "undefined") return;
  try {
    const e = err instanceof Error ? err : new Error(typeof err === "string" ? err : JSON.stringify(err));
    const key = `${where}:${e.message}`;
    // The same error in a render loop would otherwise send hundreds.
    if (sent.has(key) || sent.size >= MAX_PER_VISIT) return;
    sent.add(key);
    // Noise that isn't ours: extensions, and the browser cancelling fetches
    // when someone leaves the page.
    if (/ResizeObserver loop|chrome-extension:|moz-extension:|Load failed|Failed to fetch|AbortError/i.test(`${e.message} ${e.stack ?? ""}`)) {
      return;
    }
    const body = JSON.stringify({
      where,
      message: e.message.slice(0, 500),
      stack: (e.stack ?? "").slice(0, 4000),
      path: window.location.pathname,
      userAgent: navigator.userAgent.slice(0, 300),
      extra: extra ?? null,
    });
    // sendBeacon survives the page closing; fetch is the fallback.
    const blob = new Blob([body], { type: "application/json" });
    if (!navigator.sendBeacon?.("/api/log-error", blob)) {
      void fetch("/api/log-error", { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => {});
    }
  } catch {
    // Reporting must never be the thing that breaks.
  }
}
