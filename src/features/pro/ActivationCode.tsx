"use client";

import { useState } from "react";
import { redeemCode } from "@/lib/billing";

/**
 * "Have an activation code?" - a quiet link that opens into a code box. A good
 * code comps the account (Birdie Boss, and Pro free on every tournament they
 * run), so friends never meet a paywall.
 */
export function ActivationCode({
  tone = "light",
  tripId,
  onActivated,
}: {
  tone?: "light" | "dark";
  tripId?: string;
  onActivated?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const dark = tone === "dark";

  async function apply() {
    if (!code.trim() || busy) return;
    setBusy(true);
    setErr(null);
    const problem = await redeemCode(code, tripId);
    setBusy(false);
    if (problem) {
      setErr(problem);
      return;
    }
    setDone(true);
    onActivated?.();
  }

  if (done) {
    return (
      <p className={`mt-3 text-center text-sm font-black ${dark ? "text-accent" : "text-fairway-900"}`}>
        ✓ Activated - Pro is on the house, on every tournament you run.
      </p>
    );
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`mt-3 w-full text-center text-sm font-bold underline underline-offset-2 ${dark ? "text-emerald-100/80" : "text-slate-500"}`}
      >
        Have an activation code?
      </button>
    );
  }

  return (
    <div className="mt-3">
      <div className="flex gap-2">
        <input
          value={code}
          onChange={(e) => {
            setCode(e.target.value);
            setErr(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") void apply();
          }}
          placeholder="Activation code"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-label="Activation code"
          className={`min-w-0 flex-1 rounded-xl border px-3 py-2.5 text-base outline-none ${
            dark ? "border-white/20 bg-black/25 text-white placeholder:text-emerald-100/50" : "border-sand-200 bg-white text-ink"
          }`}
        />
        <button
          type="button"
          onClick={() => void apply()}
          disabled={busy || !code.trim()}
          className={`shrink-0 rounded-xl px-4 py-2.5 font-black disabled:opacity-50 ${dark ? "bg-accent text-ink" : "bg-fairway-900 text-white"}`}
        >
          {busy ? "…" : "Apply"}
        </button>
      </div>
      {err ? <p className={`mt-1.5 text-center text-xs font-bold ${dark ? "text-red-200" : "text-red-600"}`}>{err}</p> : null}
    </div>
  );
}
