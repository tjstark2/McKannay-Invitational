import { useState } from "react";
import { useTripState } from "@/features/trip/state/TripStateContext";
import { useViewer } from "@/features/trip/state/ViewerContext";
import { roundLifecycle } from "@/features/trip/roundLifecycle";
import { RoundLifecycleButton } from "@/features/trip/components/RoundLifecycleButton";
import { roundProblems } from "@/features/trip/readiness";
import { useLiveRound } from "@/features/trip/scoring/useLiveRound";

function todayYMD() {
  const d = new Date();
  const m = `${d.getMonth() + 1}`.padStart(2, "0");
  const day = `${d.getDate()}`.padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

/** "8:10 AM" -> "7:40 AM". */
function opensAt(clock: string | undefined): string | null {
  const m = clock?.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!m) return null;
  let h = Number(m[1]) % 12;
  if (m[3].toUpperCase() === "PM") h += 12;
  const t = (h * 60 + Number(m[2]) - 30 + 1440) % 1440;
  const hh = Math.floor(t / 60);
  return `${hh % 12 === 0 ? 12 : hh % 12}:${String(t % 60).padStart(2, "0")} ${hh >= 12 ? "PM" : "AM"}`;
}

// Organizers only: the next round in the coming week, and whether it's ready.
// Not ready -> exactly what's missing and where to fix it. Ready -> when
// scoring opens by itself, with the option to open early.
export function RoundTodayBanner() {
  const { rounds, players, matches, trip, scores } = useTripState();
  const { canManage } = useViewer();
  const live = useLiveRound();
  const [dismissed, setDismissed] = useState<string[]>([]);

  if (!canManage) return null;
  // A live round where every card is in: nothing posts until someone finishes
  // it (the automatic close needs the round clock running), so say so.
  // Hole-by-hole: every card has every hole (totals only post when a card is
  // confirmed, and name-only or slow players may never confirm).
  const allIn = rounds.find((r) => {
    if (roundLifecycle(r) !== "live") return false;
    const ids = r.teeTimes.flatMap((t) => t.players ?? []);
    if (ids.length === 0) return false;
    if (live.round?.id === r.id && live.rows.length > 0) {
      return ids.every((id) => live.rows.some((row) => row.playerId === id && row.complete));
    }
    return ids.every((id) => scores.some((s) => s.roundId === r.id && s.playerId === id && s.grossScore != null));
  });
  if (allIn) {
    return (
      <div className="mx-5 mt-4 rounded-2xl border-[1.5px] border-emerald-300 bg-emerald-50 p-4">
        <p className="text-sm font-black text-ink">✅ Every card is in for {allIn.title}</p>
        <p className="mt-0.5 text-xs leading-5 text-slate-700">
          Give everyone a minute to confirm and vote, then finish it - that posts the points and drops the awards.
        </p>
        <div className="mt-3">
          <RoundLifecycleButton round={allIn} compact />
        </div>
      </div>
    );
  }
  // While a round is being played the scorecard owns the screen; the next
  // round's reminder can wait until this one is over.
  if (rounds.some((r) => roundLifecycle(r) === "live")) return null;

  // Every round is in but nobody has called it: say what's left to do, or
  // the trip just sits there with "projected" on everything.
  if (rounds.length > 0 && rounds.every((r) => r.finishedAt) && !trip.wrappedAt) {
    return (
      <div className="rounded-2xl border-[1.5px] border-amber-300 bg-amber-50 p-4">
        <p className="text-[14px] font-black text-ink">🏆 Every round is in</p>
        <p className="mt-1 text-[13px] leading-5 text-slate-700">
          Check the cards, then end the tournament - it crowns the champions, locks the scores and opens Trip Wrapped for everyone.
        </p>
        <a
          href={`/manage/${trip.joinCode}`}
          className="mt-2 inline-block rounded-xl bg-fairway-900 px-3 py-2 text-xs font-black text-white"
        >
          End it in Manage ›
        </a>
      </div>
    );
  }

  const ymd = todayYMD();
  const maxYmd = new Date(Date.now() + 6 * 86400000).toISOString().slice(0, 10);
  const due = rounds.find(
    (r) => r.roundDate && String(r.roundDate).slice(0, 10) <= maxYmd && roundLifecycle(r) === "not_started" && !dismissed.includes(r.id)
  );
  if (!due) return null;

  const dueYmd = String(due.roundDate).slice(0, 10);
  const when = dueYmd < ymd ? "was scheduled" : dueYmd === ymd ? "is today" : "is coming up";
  const problems = roundProblems({
    holeByHole: Boolean(due.holeByHole),
    roundDate: due.roundDate ?? null,
    courseId: due.courseId || null,
    courseHoles: null, // checked in Manage, where the hole data is loaded
    teeTimes: due.teeTimes.map((t) => ({ id: t.id, time: t.time, playerIds: t.players ?? [] })),
    formatOf: () => due.format,
    netOnly: [],
    handicapOf: (id) => players.find((p) => p.id === id)?.handicapIndex,
    teamOf: (id) => {
      const t = players.find((p) => p.id === id)?.team;
      return t === "A" || t === "B" ? t : null;
    },
    matches: matches.filter((m) => m.roundId === due.id).map((m) => ({ playerIds: [...m.aPlayers, ...m.bPlayers] })),
  });
  const first = due.teeTimes.map((t) => t.time).find(Boolean);
  const opens = opensAt(first);

  return (
    <div className={`mx-5 mt-4 rounded-2xl border p-4 ${problems.length ? "border-amber-300 bg-amber-50" : "border-accent/40 bg-accent/10"}`}>
      <div className="flex items-start gap-3">
        <span className="text-xl" aria-hidden="true">{problems.length ? "⚠️" : "📣"}</span>
        <div className="flex-1">
          <p className="text-sm font-black text-ink">
            {due.title} {when}
            {problems.length ? " - not ready yet" : ""}
          </p>
          {problems.length ? (
            <>
              <p className="mt-0.5 text-xs leading-5 text-amber-900">Still needed: {problems.map((p) => p.text).join(", ")}.</p>
              <a href={`/manage/${trip.joinCode}`} className="mt-2 inline-block rounded-xl bg-fairway-900 px-3 py-2 text-xs font-black text-white">
                Fix it in Manage ›
              </a>
            </>
          ) : (
            <>
              <p className="mt-0.5 text-xs leading-5 text-slate-600">
                {due.holeByHole && opens
                  ? `All set - scoring opens by itself around ${opens}, 30 minutes before the first group. Only open it now if you're teeing off early.`
                  : "All set. Open it when your group is ready to start entering scores."}
              </p>
              <div className="mt-3">
                <RoundLifecycleButton round={due} compact />
              </div>
            </>
          )}
        </div>
        <button onClick={() => setDismissed((d) => [...d, due.id])} aria-label="Dismiss" className="rounded-full px-2 text-lg font-black text-slate-400">
          ×
        </button>
      </div>
    </div>
  );
}
