"use client";

import { useMemo } from "react";
import { useTripState } from "@/features/trip/state/TripStateContext";
import { PlayerAvatar } from "@/features/avatar/PlayerAvatar";
import { wonOnCountback, type LiveRow } from "@/features/trip/scoring/liveStandings";
import { useLiveRound } from "@/features/trip/scoring/useLiveRound";
import { isFieldFormat, isTeamBall } from "@/features/trip/scoring/engine";

type Row = {
  playerId: string;
  name: string;
  avatarId?: string;
  emoji?: string;
  team: "A" | "B";
  thru: number;
  netToPar: number;
  /** Share of a point this card is on for (net-score rounds). */
  share: number;
  /** Level on net with a neighbour and split by the countback. */
  countback: boolean;
  complete: boolean;
};

/**
 * Live board for a hole-by-hole round. Subscribes to hole_scores so the group
 * watches the race move while they play.
 */
export function LiveLeaderboard({ roundId }: { roundId: string }) {
  // The shared live round: the same engine result every other screen shows.
  const liveRound = useLiveRound();
  const round = liveRound.round?.id === roundId ? liveRound.round : null;
  const result = round ? liveRound.result : null;
  if (liveRound.loading) return null;
  // Scramble / alternate shot: everyone carries their side's one ball, so a
  // per-player "true net" ranks nothing real (it put a 28 at -18).
  const groups = liveRound.input?.groups ?? [];
  if (round && groups.length > 0 && groups.every((g) => isTeamBall(g.format))) return null;
  // Outside a net or Stableford game this board ranks everyone off their full
  // handicap, not the match allowance - it used to say "this round's
  // allowance", so a 90% best ball round read as if the numbers were at 90%.
  const fullHandicap = groups.length > 0 && !groups.some((g) => isFieldFormat(g.format));
  return (
    <NetBoard
      note={
        fullHandicap
          ? groups.every((g) => g.format === "casual")
            ? "Each player's net off their full handicap - bragging rights only, no team points."
            : "Each player's net off their full handicap - bragging rights. The matches use the round's allowance."
          : undefined
      }
      rows={round ? liveRound.rows : []}
      shares={result?.shares ?? new Map<string, number>()}
      pointCount={result?.netCount ?? 0}
      placeValue={result?.netValue ?? 1}
      live={!round?.finishedAt}
    />
  );
}

/**
 * A ranked true-net board. Field games shade the scoring places and draw the
 * points cut. Used live (from the engine) and for closed rounds (from the
 * recorded results), so both look and read the same.
 */
export function NetBoard({
  rows: live,
  shares,
  pointCount,
  live: isLive,
  title,
  note,
  placeValue = 1,
}: {
  /** Points each scoring place is worth (individual net). */
  placeValue?: number;
  /** Replaces the line under the title when the board isn't a points game. */
  note?: string;
  rows: (Pick<LiveRow, "playerId" | "thru" | "netToPar" | "complete"> & Partial<LiveRow>)[];
  shares: Map<string, number>;
  pointCount: number;
  live: boolean;
  title?: string;
}) {
  const { players } = useTripState();
  const isNetScore = pointCount > 0;

  const rows: Row[] = useMemo(
    () =>
      live.flatMap((r, i) => {
        const p = players.find((x) => x.id === r.playerId);
        if (!p) return [];
        const prev = live[i - 1];
        const next = live[i + 1];
        const cb = (x?: typeof r, y?: typeof r) =>
          Boolean(x && y && x.netByHole && y.netByHole && wonOnCountback(x as LiveRow, y as LiveRow));
        return [
          {
            playerId: p.id,
            name: p.name,
            avatarId: p.avatarId,
            emoji: p.avatarEmoji,
            team: p.team,
            thru: r.thru,
            netToPar: r.netToPar,
            share: shares.get(p.id) ?? 0,
            countback: cb(prev, r) || cb(r, next),
            complete: r.complete,
          },
        ];
      }),
    [live, players, shares]
  );

  if (rows.length === 0)
    return (
      <p className="text-[13px] text-slate-400">
        No scores yet. The board fills in as the groups play.
      </p>
    );

  const fmt = (n: number) => (n === 0 ? "E" : n > 0 ? `+${n}` : `${n}`);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2">
        {isLive ? (
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-2 w-2 animate-ping rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
          </span>
        ) : null}
        <p className="text-xs font-black uppercase tracking-wide text-slate-500">
          {title ?? (isLive ? "Live · net to par" : "Final · net to par")}
        </p>
      </div>
      {isNetScore ? (
        <p className="text-[12px] font-semibold text-slate-500">
          Lowest {pointCount} net {pointCount === 1 ? "card scores" : "cards score"} {placeValue === 1 ? "a point" : `${placeValue} points`} for their team. Ties split on the back nine, then last 6, 3 and 1.
        </p>
      ) : (
        <p className="text-[12px] font-semibold text-slate-500">{note ?? "Each player's net, off their own handicap at this round's allowance."}</p>
      )}
      {rows.map((r, i) => (
        <div key={r.playerId}>
        {/* One cut line, under the last card in the points. A dead heat on the
            cut sits above it, marked "Tied on the cut" (it used to draw a cut
            above and below the tied pair). */}
        {isNetScore && i > 0 && rows[i - 1].share > 0 && r.share === 0 ? (
          <div className="my-1 flex items-center gap-2" aria-label="Points cut line">
            <span className="h-px flex-1 border-t border-dashed border-gold/70" />
            <span className="text-[10px] font-black uppercase tracking-wide text-amber-600">Points cut</span>
            <span className="h-px flex-1 border-t border-dashed border-gold/70" />
          </div>
        ) : null}
        <div
          className={`flex items-center gap-2 rounded-xl px-3 py-2 ${
            isNetScore && r.share > 0 ? "bg-emerald-50 ring-1 ring-emerald-200" : "bg-white"
          }`}
        >
          <span className="w-5 text-[13px] font-black text-slate-400">{i + 1}</span>
          <PlayerAvatar
            avatarId={r.avatarId}
            emoji={r.emoji}
            name={r.name}
            size={26}
            playerId={r.playerId}
            ring={r.team === "A" ? "#e5484d" : "#3b82f6"}
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[14px] font-black text-ink">{r.name}</span>
            {(() => {
              if (!isNetScore) return null;
              // Countback only matters where it moved someone across the cut:
              // level on net with a card the other side of the line. Two players
              // tied for 6th with nothing at stake used to read "split on countback".
              const acrossCut =
                r.countback && rows.some((o) => o.playerId !== r.playerId && o.netToPar === r.netToPar && (o.share > 0) !== (r.share > 0));
              if (r.share === 0 && !acrossCut) return null;
              return (
                <span className={`block text-[11px] font-bold ${r.share > 0 ? "text-emerald-700" : "text-slate-500"}`}>
                  {r.share >= placeValue - 1e-9
                    ? placeValue === 1
                      ? "In the points"
                      : `In the points - ${placeValue} pts`
                    : r.share > 0
                      ? `Tied on the cut - ${Math.round(r.share * 100) / 100} pt`
                      : "Missed the cut on countback"}
                  {acrossCut && r.share >= placeValue - 1e-9 ? " · won on countback" : ""}
                </span>
              );
            })()}
          </span>
          <span className="text-[12px] font-bold text-slate-400">{r.complete ? "F" : `thru ${r.thru}`}</span>
          <span
            className={`w-10 text-right text-[14px] font-black ${
              r.netToPar < 0 ? "text-emerald-600" : r.netToPar === 0 ? "text-ink" : "text-slate-500"
            }`}
          >
            {fmt(r.netToPar)}
          </span>
        </div>
        </div>
      ))}
    </div>
  );
}
