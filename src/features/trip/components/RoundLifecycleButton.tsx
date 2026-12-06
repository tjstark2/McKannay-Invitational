import { useEffect, useState } from "react";
import { setOverlayOpen } from "@/features/trip/tour/overlayState";
import type { Round } from "@/types/domain";
import { useTripState } from "@/features/trip/state/TripStateContext";
import { useViewer } from "@/features/trip/state/ViewerContext";
import { roundLifecycle } from "@/features/trip/roundLifecycle";
import { finishRound } from "@/lib/roundActions";
import { useLiveRound } from "@/features/trip/scoring/useLiveRound";

/** Hole-by-hole: players in the round with fewer holes entered than the round has. */
export function playersShortOfHoles(
  round: Round,
  players: { id: string; name: string }[],
  holeScores: { playerId: string; hole: number }[],
  holeCount: number
) {
  const teeIds = new Set(round.teeTimes.flatMap((t) => t.players));
  const participants = teeIds.size ? players.filter((p) => teeIds.has(p.id)) : players;
  return participants.filter((p) => new Set(holeScores.filter((h) => h.playerId === p.id).map((h) => h.hole)).size < holeCount);
}

// Players in a round who do not yet have a full (gross) score recorded.
export function unscoredPlayers(
  round: Round,
  players: { id: string; name: string }[],
  scores: { roundId: string; playerId: string; grossScore?: number }[]
) {
  const teeIds = new Set(round.teeTimes.flatMap((t) => t.players));
  const participants = teeIds.size
    ? players.filter((p) => teeIds.has(p.id))
    : players;
  return participants.filter((p) => {
    const s = scores.find(
      (sc) => sc.roundId === round.id && sc.playerId === p.id
    );
    return !s || s.grossScore == null;
  });
}

export function RoundLifecycleButton({
  round,
  compact = false,
}: {
  round: Round;
  compact?: boolean;
}) {
  const { players, scores, updateRound, trip } = useTripState();
  const { canManage } = useViewer();
  const live = useLiveRound();
  const [confirm, setConfirm] = useState<null | "start" | "finish">(null);
  // The confirm owns the screen - an awards reveal or vote waits for it.
  useEffect(() => {
    setOverlayOpen(`lifecycle-${round.id}`, Boolean(confirm));
    return () => setOverlayOpen(`lifecycle-${round.id}`, false);
  }, [confirm, round.id]);
  const [finishing, setFinishing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!canManage) return null;
  if (trip.wrappedAt) return null; // tournament locked
  const life = roundLifecycle(round);

  // On a hole-by-hole trip a card's total is only written when the round
  // closes, so counting totals listed EVERYONE as unscored. Count the holes
  // actually entered instead.
  const holeByHole = trip.scoringMode === "hole_by_hole";
  const holesKnown = holeByHole && live.round?.id === round.id && live.holeCount > 0;
  const missing = holeByHole
    ? holesKnown
      ? playersShortOfHoles(round, players, live.holeScores, live.holeCount)
      : []
    : unscoredPlayers(round, players, scores);

  const doStart = () => {
    updateRound(round.id, { startedAt: new Date().toISOString() });
    setConfirm(null);
  };
  // The full close on the server - results, totals, awards, everyone told.
  // This button used to just stamp the round finished, which skipped all of
  // it: the same shortcut that lost points on the 2026 trip.
  const doFinish = async () => {
    setFinishing(true);
    setError(null);
    const result = await finishRound(round.id, trip.id);
    setFinishing(false);
    if (!result.ok) {
      setError(`Couldn't finish ${round.title}: ${result.error ?? "try again"}`);
      return;
    }
    // Reflect it straight away; the server has already written it.
    updateRound(round.id, { finishedAt: new Date().toISOString() });
    setConfirm(null);
  };
  const doReopen = () => updateRound(round.id, { finishedAt: null });

  const base = compact
    ? "rounded-xl px-4 py-2 text-sm font-black"
    : "flex-1 rounded-xl px-4 py-2.5 text-sm font-black";

  return (
    <>
      <div className={compact ? "" : "flex gap-2"}>
        {life === "not_started" ? (
          <button
            onClick={() => setConfirm("start")}
            className={`${base} bg-fairway-900 text-white`}
          >
            Start round
          </button>
        ) : life === "live" ? (
          <button
            onClick={() => setConfirm("finish")}
            className={`${base} border-2 border-accent bg-accent/10 text-[#a07a06]`}
          >
            Finish round
          </button>
        ) : (
          <button
            onClick={doReopen}
            className={`${base} border border-line bg-white text-fairway-900`}
          >
            Reopen round
          </button>
        )}
      </div>

      {confirm ? (
        <div
          className="fixed inset-0 z-[120] flex items-end justify-center bg-black/40 p-4 sm:items-center"
          onClick={() => setConfirm(null)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            {confirm === "start" ? (
              <>
                <h3 className="text-lg font-black text-ink">
                  Open {round.title}?
                </h3>
                <p className="mt-1 text-sm text-slate-600">
                  Players will be able to enter their scores for this round.
                </p>
                <div className="mt-5 flex gap-2">
                  <button
                    onClick={() => setConfirm(null)}
                    className="flex-1 rounded-xl border border-line bg-white py-3 font-black text-slate-600"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={doStart}
                    className="flex-1 rounded-xl bg-fairway-900 py-3 font-black text-white"
                  >
                    Open round
                  </button>
                </div>
              </>
            ) : (
              <>
                <h3 className="text-lg font-black text-ink">
                  Finish {round.title}?
                </h3>
                <p className="mt-1 text-sm text-slate-600">
                  This closes the round, posts the points and hands out the
                  awards. You can reopen it later if needed.
                </p>
                {missing.length > 0 ? (
                  <div className="mt-3 rounded-2xl border border-accent/40 bg-accent/10 p-3">
                    <p className="text-xs font-black uppercase tracking-wide text-[#a07a06]">
                      Haven&apos;t entered a full score yet
                    </p>
                    <p className="mt-1 text-sm font-bold text-ink">
                      {missing.map((p) => p.name).join(", ")}
                    </p>
                  </div>
                ) : (
                  <p className="mt-3 rounded-2xl bg-mint/15 p-3 text-sm font-bold text-green">
                    Everyone has entered a full score.
                  </p>
                )}
                {error ? (
                  <p className="mt-3 rounded-2xl bg-red-50 p-3 text-sm font-bold text-red-700">{error}</p>
                ) : null}
                <div className="mt-5 flex gap-2">
                  <button
                    onClick={() => setConfirm(null)}
                    className="flex-1 rounded-xl border border-line bg-white py-3 font-black text-slate-600"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={doFinish}
                    // TJ's rule: a round can't be finished until every score is in.
                    disabled={finishing || missing.length > 0}
                    className="flex-1 rounded-xl border-2 border-accent bg-accent/10 py-3 font-black text-[#a07a06] disabled:opacity-60"
                  >
                    {finishing ? "Finishing..." : missing.length > 0 ? "Scores missing" : "Finish round"}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}
