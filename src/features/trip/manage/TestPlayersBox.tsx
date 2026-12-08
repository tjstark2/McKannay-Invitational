"use client";

// Test mode, for the app's own testers only. Lets an organizer add a player
// by name - no account - so a whole trip can be rehearsed. The server decides
// who sees this; for everyone else it renders nothing. Real tournaments stay
// sign-up only, and a tournament with a test player never counts in stats.

import { fmtHcp } from "@/lib/format";
import { useCallback, useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase/client";
import { authedPost } from "@/lib/notify";

type TestPlayer = { id: string; display_name: string; handicap_index: number | null; team: string | null };

export function TestPlayersBox({ tripId, teamNames }: { tripId: string; teamNames: { a: string; b: string } }) {
  const [allowed, setAllowed] = useState(false);
  const [list, setList] = useState<TestPlayer[]>([]);
  const [name, setName] = useState("");
  const [hcp, setHcp] = useState("");
  const [team, setTeam] = useState<"A" | "B">("A");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const sb = getSupabaseClient();
    if (!sb) return;
    const [{ data: players }, { data: teams }] = await Promise.all([
      sb.from("players").select("id,display_name,handicap_index,team_id,account_id").eq("trip_id", tripId),
      sb.from("teams").select("id,code").eq("trip_id", tripId),
    ]);
    const codeOf = new Map(((teams ?? []) as { id: string; code: string }[]).map((t) => [t.id, t.code]));
    setList(
      ((players ?? []) as { id: string; display_name: string; handicap_index: number | null; team_id: string | null; account_id: string | null }[])
        .filter((p) => !p.account_id)
        .map((p) => ({ id: p.id, display_name: p.display_name, handicap_index: p.handicap_index, team: p.team_id ? codeOf.get(p.team_id) ?? null : null }))
    );
  }, [tripId]);

  useEffect(() => {
    (async () => {
      const sb = getSupabaseClient();
      if (!sb) return;
      const token = (await sb.auth.getSession()).data.session?.access_token;
      if (!token) return;
      const res = await fetch(`/api/test-players?tripId=${encodeURIComponent(tripId)}`, {
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => null);
      const body = res ? await res.json().catch(() => ({})) : {};
      if (body.allowed) {
        setAllowed(true);
        void load();
      }
    })();
  }, [tripId, load]);

  if (!allowed) return null;

  async function add() {
    setMsg(null);
    if (!name.trim()) return setMsg("Give them a name.");
    // Golf writes a plus handicap as "+2"; it's stored as -2 (the Teams tab
    // does the same). "+2" used to save as an ordinary 2. Blank means no
    // handicap yet, like a member who hasn't set one - not scratch.
    const raw = hcp.trim();
    const handicap = raw === "" ? null : raw.startsWith("+") ? -Number(raw.slice(1)) : Number(raw);
    if (handicap != null && (!Number.isFinite(handicap) || handicap < -10 || handicap > 54)) {
      return setMsg(`${raw} is not a handicap between +10 and 54.`);
    }
    // Busy only once the input is good - a bad handicap used to leave the
    // button stuck on "Adding..." until a reload.
    setBusy(true);
    const res = await authedPost("/api/test-players", { tripId, name: name.trim(), handicap, team }).catch(() => null);
    const body = res ? await res.json().catch(() => ({})) : {};
    setBusy(false);
    if (!res || !res.ok || !body.ok) return setMsg(body.error ?? "That didn't save. Check your signal and try again.");
    setName("");
    setHcp("");
    setMsg(`Added. This tournament is now a test - it won't count in anyone's stats.`);
    void load();
  }

  return (
    <section className="mt-7 rounded-2xl border-2 border-dashed border-sky-300 bg-sky-50 p-4">
      <p className="text-xs font-black uppercase tracking-wide text-sky-800">Test mode - only you see this</p>
      <p className="mt-1 text-[13px] leading-5 text-sky-900">
        Add a player by name, with no account, to rehearse a whole trip. Their scores are entered by whoever is in their group. A
        tournament with a test player is marked as a test and never counts toward profiles or stats.
      </p>
      <div className="mt-3 grid grid-cols-[1fr_80px] gap-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Name, e.g. Mike R."
          className="rounded-xl border-[1.5px] border-sky-200 bg-white px-3 py-2 text-sm outline-none focus:border-sky-600"
        />
        <input
          value={hcp}
          onChange={(e) => setHcp(e.target.value.replace(/[^0-9.+-]/g, "").slice(0, 5))}
          inputMode="decimal"
          placeholder="Hcp"
          className="rounded-xl border-[1.5px] border-sky-200 bg-white px-3 py-2 text-sm outline-none focus:border-sky-600"
        />
      </div>
      <div className="mt-2 flex gap-2">
        {(["A", "B"] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTeam(t)}
            className={`flex-1 rounded-xl border-[1.5px] px-3 py-2 text-sm font-black ${
              team === t ? "border-sky-700 bg-sky-700 text-white" : "border-sky-200 bg-white text-sky-900"
            }`}
          >
            {t === "A" ? teamNames.a : teamNames.b}
          </button>
        ))}
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={() => void add()}
        className="mt-2 w-full rounded-xl bg-sky-700 px-4 py-2.5 text-sm font-black text-white disabled:opacity-50"
      >
        {busy ? "Adding…" : "Add test player"}
      </button>
      {msg ? <p className="mt-2 text-[12.5px] font-bold text-sky-900">{msg}</p> : null}
      {list.length ? (
        <ul className="mt-3 space-y-1">
          {list.map((p) => (
            <li key={p.id} className="flex justify-between rounded-lg bg-white px-3 py-1.5 text-[13px]">
              <span className="font-bold text-ink">{p.display_name}</span>
              <span className="text-slate-500">
                {fmtHcp(p.handicap_index)} · {p.team === "A" ? teamNames.a : p.team === "B" ? teamNames.b : "no team"}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
