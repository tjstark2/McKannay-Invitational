"use client";

// tourneybirdie.com/setup - is every outside-the-code job done? Paste the
// CRON_SECRET, get a green/red list. The secret stays in this tab only.

import { useState } from "react";

type Check = { group: string; name: string; status: "ok" | "warn" | "fail" | "manual"; detail: string };

const ICON = { ok: "✅", warn: "🟡", fail: "❌", manual: "👀" } as const;

export default function SetupPage() {
  const [secret, setSecret] = useState("");
  const [checks, setChecks] = useState<Check[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/setup-check", { method: "POST", headers: { Authorization: `Bearer ${secret.trim()}` } });
      const body = (await res.json()) as { ok: boolean; checks?: Check[]; error?: string };
      if (!body.ok) setError(body.error ?? "Couldn't check.");
      else setChecks(body.checks ?? []);
    } catch {
      setError("Couldn't reach the server.");
    }
    setBusy(false);
  }

  const groups = checks ? [...new Set(checks.map((c) => c.group))] : [];
  const fails = checks?.filter((c) => c.status === "fail").length ?? 0;
  const warns = checks?.filter((c) => c.status === "warn").length ?? 0;

  return (
    <main className="mx-auto min-h-screen max-w-xl bg-white px-4 pb-16 pt-8">
      <h1 className="text-2xl font-black text-ink">Setup check</h1>
      <p className="mt-1 text-sm font-semibold text-slate-500">
        Everything outside the code, checked live. Paste your CRON_SECRET (Vercel &gt; Settings &gt; Environment Variables).
      </p>
      <div className="mt-4 flex gap-2">
        <input
          type="password"
          value={secret}
          onChange={(e) => setSecret(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && secret && run()}
          placeholder="CRON_SECRET"
          className="min-w-0 flex-1 rounded-xl border border-line px-3 py-2.5 text-sm"
        />
        <button onClick={run} disabled={!secret || busy} className="rounded-xl bg-fairway-900 px-4 py-2.5 text-sm font-black text-white disabled:opacity-50">
          {busy ? "Checking…" : checks ? "Check again" : "Check"}
        </button>
      </div>
      {error ? <p className="mt-3 text-sm font-bold text-red-700">{error}</p> : null}
      {checks ? (
        <>
          <p className={`mt-5 rounded-xl px-3 py-2 text-sm font-black ${fails ? "bg-red-50 text-red-700" : warns ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-800"}`}>
            {fails ? `${fails} to fix` : "Nothing broken"}
            {warns ? ` · ${warns} to look at` : ""}
          </p>
          {groups.map((g) => (
            <section key={g} className="mt-5">
              <h2 className="text-xs font-black uppercase tracking-wide text-slate-500">{g}</h2>
              <div className="mt-2 divide-y divide-slate-100 rounded-xl border border-line">
                {checks.filter((c) => c.group === g).map((c, i) => (
                  <div key={i} className="flex gap-3 px-3 py-2.5">
                    <span className="shrink-0">{ICON[c.status]}</span>
                    <div className="min-w-0">
                      <p className="text-sm font-black text-ink">{c.name}</p>
                      <p className="text-xs font-semibold text-slate-500">{c.detail}</p>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </>
      ) : null}
    </main>
  );
}
