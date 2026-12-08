"use client";

// Different tees for some players in one round. Their course handicap then
// uses that tee's rating and slope - the official way to mix tees.

import { useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase/client";

type TeeLite = { id: string; name: string; rating: number | null; slope: number | null };

export function PlayerTees({
  roundId,
  tripId,
  roster,
  tees,
  roundTeeId,
  canEdit,
  started = false,
}: {
  roundId: string;
  tripId: string;
  roster: { id: string; name: string }[];
  tees: TeeLite[];
  roundTeeId: string | null;
  canEdit: boolean;
  /** The round is live - a change now moves strokes on holes already played. */
  started?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [byPlayer, setByPlayer] = useState<Record<string, string>>({});
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const sb = getSupabaseClient();
    if (!sb) return;
    let off = false;
    void sb
      .from("round_player_tees")
      .select("player_id,tee_id")
      .eq("round_id", roundId)
      .then(({ data, error: e }) => {
        if (off) return;
        if (e) {
          setMissing(true);
          return;
        }
        const m: Record<string, string> = {};
        for (const r of (data ?? []) as { player_id: string; tee_id: string }[]) m[r.player_id] = r.tee_id;
        setByPlayer(m);
      });
    return () => {
      off = true;
    };
  }, [roundId]);

  if (missing || tees.length < 2) return null;
  const roundTee = tees.find((t) => t.id === roundTeeId);
  const count = Object.keys(byPlayer).length;

  async function setTee(playerId: string, teeId: string) {
    const sb = getSupabaseClient();
    if (!sb) return;
    setError(null);
    const prev = byPlayer;
    if (!teeId || teeId === roundTeeId) {
      const next = { ...byPlayer };
      delete next[playerId];
      setByPlayer(next);
      const { error: e } = await sb.from("round_player_tees").delete().eq("round_id", roundId).eq("player_id", playerId);
      if (e) {
        setByPlayer(prev);
        setError("Couldn't save that - try again.");
      } else window.dispatchEvent(new CustomEvent("tb-player-tees-changed", { detail: roundId }));
      return;
    }
    setByPlayer({ ...byPlayer, [playerId]: teeId });
    const { error: e } = await sb
      .from("round_player_tees")
      .upsert({ round_id: roundId, player_id: playerId, trip_id: tripId, tee_id: teeId }, { onConflict: "round_id,player_id" });
    if (e) {
      setByPlayer(prev);
      setError("Couldn't save that - try again.");
    } else window.dispatchEvent(new CustomEvent("tb-player-tees-changed", { detail: roundId }));
  }

  return (
    <div className="col-span-2 rounded-xl border-[1.5px] border-sand-200 bg-white p-2.5">
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-center justify-between text-left">
        <span>
          <span className="block text-[12px] font-black text-ink">Different tees for some players</span>
          <span className="block text-[11px] font-semibold text-slate-500">
            {count === 0 ? `Everyone plays ${roundTee?.name ?? "the round's tees"}` : `${count} player${count === 1 ? "" : "s"} on other tees`}
          </span>
        </span>
        <span className="text-[12px] font-black text-fairway-900">{open ? "Hide" : "Set"}</span>
      </button>
      {open ? (
        <div className="mt-2 space-y-1.5">
          <p className="text-[11px] leading-4 text-slate-500">
            Their course handicap uses that tee&apos;s rating and slope, so strokes stay fair across tees.
          </p>
          {started ? (
            <p className="rounded-lg bg-amber-50 px-2 py-1.5 text-[11.5px] font-bold leading-4 text-amber-900">
              This round has started. Changing someone&apos;s tees now changes their strokes for the whole round, holes already played
              included.
            </p>
          ) : null}
          {roster.map((p) => (
            <label key={p.id} className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-bold text-ink">{p.name}</span>
              <select
                disabled={!canEdit}
                value={byPlayer[p.id] ?? ""}
                onChange={(e) => void setTee(p.id, e.target.value)}
                className="rounded-lg border-[1.5px] border-sand-200 px-2 py-1 text-[12px] font-bold"
              >
                <option value="">Round tees{roundTee ? ` (${roundTee.name})` : ""}</option>
                {tees
                  .filter((t) => t.id !== roundTeeId)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} {t.rating ?? "?"}/{t.slope ?? "?"}
                    </option>
                  ))}
              </select>
            </label>
          ))}
          {error ? <p className="text-[11px] font-bold text-red-700">{error}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
