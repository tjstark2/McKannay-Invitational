"use client";

// Opt-in live link for people following from home. Off by default; switching
// it off kills the old link for good, and switching on again makes a new one.

import { useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase/client";

function newToken(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function WatchLinkCard({ tripId, canManage }: { tripId: string; canManage: boolean }) {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    let alive = true;
    void supabase
      .from("trips")
      .select("watch_token")
      .eq("id", tripId)
      .maybeSingle()
      .then(({ data, error: e }) => {
        if (!alive) return;
        // Column missing = Bundle I SQL not run yet. Hide rather than break.
        setToken(e ? undefined : ((data as { watch_token?: string | null } | null)?.watch_token ?? null));
        if (e) setError("setup");
      });
    return () => {
      alive = false;
    };
  }, [tripId]);

  if (error === "setup" || token === undefined) return null;

  const site = typeof window !== "undefined" ? window.location.origin : "https://www.tourneybirdie.com";
  const url = token ? `${site}/watch/${token}` : null;

  async function setLink(on: boolean) {
    const supabase = getSupabaseClient();
    if (!supabase || !canManage) return;
    setBusy(true);
    setError(null);
    const next = on ? newToken() : null;
    const { error: e } = await supabase.from("trips").update({ watch_token: next }).eq("id", tripId);
    setBusy(false);
    if (e) {
      setError("Couldn't change the link. Try again.");
      return;
    }
    setToken(next);
  }

  async function share() {
    if (!url) return;
    try {
      if (navigator.share) {
        await navigator.share({ title: "Follow along live", url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* cancelled */
    }
  }

  return (
    <div className="mt-4 rounded-2xl border border-line bg-white p-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-black uppercase tracking-wide text-slate-500">Live link for people at home</p>
          <p className="mt-1 text-[13px] leading-5 text-slate-600">
            A read-only scoreboard anyone with the link can open - no sign-in. Shows names, team points, net to par and match
            status. No chat, photos or emails.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={Boolean(token)}
          disabled={!canManage || busy}
          onClick={() => setLink(!token)}
          className={`relative mt-1 h-7 w-12 shrink-0 rounded-full transition disabled:opacity-50 ${token ? "bg-fairway-900" : "bg-slate-300"}`}
        >
          <span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition ${token ? "left-6" : "left-1"}`} />
        </button>
      </div>
      {url ? (
        <div className="mt-3 space-y-2">
          <p className="truncate rounded-xl bg-sand-50 px-3 py-2 text-[12px] font-semibold text-slate-600">{url}</p>
          <button type="button" onClick={share} className="w-full rounded-2xl bg-fairway-900 px-4 py-2.5 text-sm font-black text-white">
            {copied ? "Copied" : "Share link"}
          </button>
          <p className="text-[11px] font-semibold text-slate-400">Switch it off to kill this link. Switching it back on makes a new one.</p>
        </div>
      ) : null}
      {error ? <p className="mt-2 text-xs font-bold text-red-700">{error}</p> : null}
    </div>
  );
}
