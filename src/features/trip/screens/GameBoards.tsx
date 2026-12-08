"use client";

// Boards for the individual games in a round: Stableford (main or bonus), a
// bonus net game, and skins. Main individual net keeps its own board
// (NetBoard), so it can be skipped here.

import { PlayerAvatar } from "@/features/avatar/PlayerAvatar";
import { useTripState } from "@/features/trip/state/TripStateContext";
import { useRoundEngine } from "@/features/trip/scoring/useRoundEngine";
import { NetBoard } from "@/features/trip/screens/LiveLeaderboard";
import { SIDE_GAME_NAMES, sideGameSummary } from "@/features/trip/scoring/howItWorks";
import type { FieldGameResult, FieldRow } from "@/features/trip/scoring/engine";

export function RoundGameBoards({ roundId, skipMainNet = true, live }: { roundId: string; skipMainNet?: boolean; live?: boolean }) {
  const eng = useRoundEngine(roundId);
  if (!eng.result || !eng.setup) return null;
  const games = eng.result.games.filter((g) => !(skipMainNet && g.key === "net"));
  if (games.length === 0) return null;
  const isLive = live ?? (Boolean(eng.setup.startedAt) && !eng.setup.finishedAt);
  return (
    <div className="space-y-4">
      {games.map((g) => {
        const sg = g.side ? eng.setup!.sideGames[Number(g.key.replace("side-", ""))] : null;
        const title = g.side ? `Bonus: ${SIDE_GAME_NAMES[g.kind]}` : g.kind === "stableford" ? "Stableford" : "Individual net";
        return (
          <div key={g.key} className="rounded-2xl border border-sand-200 bg-white p-3">
            <p className="text-xs font-black uppercase tracking-wide text-slate-500">{title}</p>
            {sg ? <p className="mt-0.5 text-[12px] leading-5 text-slate-500">{sideGameSummary(sg, g.rows.length || undefined)}</p> : null}
            <div className="mt-2">
              {g.kind === "skins" ? (
                <SkinsBoard game={g} />
              ) : g.kind === "stableford" ? (
                <StablefordBoard game={g} live={isLive} />
              ) : (
                <NetBoard rows={g.rows} shares={g.shares} pointCount={g.count} placeValue={g.count > 0 ? g.available / g.count : 1} live={isLive} title={isLive ? "Live · net to par" : "Final · net to par"} />
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function StablefordBoard({ game, live }: { game: FieldGameResult; live: boolean }) {
  const { players } = useTripState();
  if (game.rows.length === 0) return <p className="text-[13px] text-slate-400">No scores yet. The board fills in as the groups play.</p>;
  return (
    <div className="space-y-1.5">
      <p className="text-[12px] font-semibold text-slate-500">
        {live ? "Live · " : "Final · "}most points wins.
        {game.count > 0 ? ` The top ${game.count} score a point for their team.` : ""}
      </p>
      {game.rows.map((r: FieldRow, i) => {
        const p = players.find((x) => x.id === r.playerId);
        if (!p) return null;
        const share = game.shares.get(r.playerId) ?? 0;
        const prev = i > 0 ? game.shares.get(game.rows[i - 1].playerId) ?? 0 : 0;
        return (
          <div key={r.playerId}>
            {game.count > 0 && i > 0 && prev > 0 && share === 0 ? (
              <div className="my-1 flex items-center gap-2" aria-label="Points cut line">
                <span className="h-px flex-1 border-t border-dashed border-gold/70" />
                <span className="text-[10px] font-black uppercase tracking-wide text-amber-600">Points cut</span>
                <span className="h-px flex-1 border-t border-dashed border-gold/70" />
              </div>
            ) : null}
            <div className={`flex items-center gap-2 rounded-xl px-3 py-2 ${share > 0 ? "bg-emerald-50 ring-1 ring-emerald-200" : "bg-[#f7f6f1]"}`}>
              <span className="w-5 text-[13px] font-black text-slate-400">{i + 1}</span>
              <PlayerAvatar avatarId={p.avatarId} emoji={p.avatarEmoji} name={p.name} size={26} playerId={p.id} ring={p.team === "A" ? "#e5484d" : "#3b82f6"} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-black text-ink">{p.name}</span>
                {share > 0 && share < 1 ? <span className="block text-[11px] font-bold text-emerald-700">Tied on the cut - {Math.round(share * 100) / 100} pt</span> : null}
              </span>
              <span className="text-[12px] font-bold text-slate-400">{r.complete ? "F" : `thru ${r.thru}`}</span>
              <span className="w-14 text-right text-[14px] font-black text-ink">{r.stableford} pts</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function SkinsBoard({ game }: { game: FieldGameResult }) {
  const { players } = useTripState();
  const sk = game.skins;
  if (!sk) return null;
  const name = (id: string | null) => (id ? players.find((p) => p.id === id)?.name ?? "Player" : "");
  const ranked = [...sk.won.entries()].sort((a, b) => b[1] - a[1]);
  const played = sk.pots.some((p) => p.holes.length > 0);
  if (!played) return <p className="text-[13px] text-slate-400">No skins yet - the first one goes once everyone in the pot has finished hole 1.</p>;
  return (
    <div className="space-y-2">
      {ranked.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {ranked.map(([id, n]) => {
            const p = players.find((x) => x.id === id);
            return (
              <span key={id} className={`rounded-full px-2.5 py-1 text-[12px] font-black text-white ${p?.team === "A" ? "bg-team-north" : "bg-team-south"}`}>
                {name(id)} · {n} skin{n === 1 ? "" : "s"}
              </span>
            );
          })}
        </div>
      ) : (
        <p className="text-[12px] font-semibold text-slate-500">No skin won yet.</p>
      )}
      {sk.pots.map((pot, i) => (
        <div key={pot.teeTimeId ?? i} className="rounded-xl bg-[#f7f6f1] p-2">
          {sk.pots.length > 1 ? (
            <p className="mb-1 text-[11px] font-black uppercase text-slate-500">{pot.playerIds.map(name).join(", ")}</p>
          ) : null}
          <div className="grid grid-cols-6 gap-1">
            {pot.holes.map((h) => (
              <div key={h.hole} className={`rounded-lg px-1 py-1 text-center ${h.winner ? "bg-white" : "bg-sand-200/60"}`}>
                <p className="text-[10px] font-black text-slate-400">{h.hole}</p>
                <p className="truncate text-[11px] font-black text-ink">{h.winner ? name(h.winner).split(" ")[0] : h.carried ? "carry" : "-"}</p>
                {h.value > 1 && h.winner ? <p className="text-[10px] font-bold text-amber-700">x{h.value}</p> : null}
              </div>
            ))}
          </div>
          {pot.carry > 0 ? (
            <p className="mt-1 text-[11.5px] font-bold text-amber-800">
              {/* After the last hole nothing carries anywhere - those skins just go unwon. */}
              {sk.open === 0
                ? `${pot.carry} skin${pot.carry === 1 ? "" : "s"} tied on the last hole - nobody wins ${pot.carry === 1 ? "it" : "them"}`
                : `${pot.carry} skin${pot.carry === 1 ? "" : "s"} carrying to the next hole`}
            </p>
          ) : null}
        </div>
      ))}
    </div>
  );
}
