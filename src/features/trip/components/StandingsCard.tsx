import { calculateTeamPoints } from "@/lib/scoring";
import { Card } from "@/components/ui/Card";
import { useTripState } from "@/features/trip/state/TripStateContext";
import { fmtPts } from "@/lib/format";

export function StandingsCard() {
  const {
    trip,
    teams,
    players,
    rounds,
    matches,
    scores,
    courses,
    scoringSettings,
  } = useTripState();

  const totals = calculateTeamPoints(
    matches,
    players,
    rounds,
    scores,
    courses,
    scoringSettings
  );

  // Nassau presses can add points beyond the plan - never show a negative.
  // Remaining = what the unfinished rounds put in play. Working it out as
  // "total minus points posted" undercounted once presses had added points
  // (a 4-point round showed "2 points remaining").
  const openRounds = rounds.filter((r) => !r.finishedAt);
  const remaining = Math.max(0, openRounds.reduce((s, r) => s + (r.pointsAvailable || 0), 0));
  // Press points, from the recorded Nassau results (each press is a third of
  // its match). Working it out as "posted minus planned" also counted a skin
  // nobody won as a negative press.
  const extra = Math.round(
    matches.reduce((s, m) => {
      if (!m.resultLabel?.startsWith("Nassau|")) return s;
      const pressesDecided = m.resultLabel
        .split("|")
        .slice(4)
        .filter((leg) => /^P\d+:[ABT]:/.test(leg)).length;
      return s + pressesDecided * (m.points / 3);
    }, 0) * 100
  ) / 100;

  // Individual net rounds share a dead heat on the cut (a third, a quarter),
  // so "4+ wins" over 7 points was wrong - 3.67 wins too. Say it straight.
  const fractional = rounds.some((r) => r.format === "net_score");
  const winLine =
    fractional && Math.abs(trip.winningNumber - (trip.retainNumber + 0.5)) < 1e-6
      ? `More than ${fmtPts(trip.retainNumber)} wins`
      : `${fmtPts(trip.winningNumber)}+ wins`;

  const teamAName = teams.find((team) => team.id === "A")?.name ?? "Team A";
  const teamBName = teams.find((team) => team.id === "B")?.name ?? "Team B";

  return (
    <section>
      <h2 className="mb-3 flex items-center gap-2 font-anton text-2xl tracking-tight text-ink">
        <span className="h-5 w-2 rounded-[3px] bg-mint" />
        Trip Standings
      </h2>

      <Card className="p-5">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 text-center">
          <div>
            <img src="/brand/team-red.png" alt="" className="mx-auto h-12 w-12 object-contain" />
            <p className="mt-1 font-bold text-team-north">{teamAName}</p>
            <p className="mt-1 font-anton text-5xl text-team-north">
              {fmtPts(totals.A)}
            </p>
          </div>

          <div className="font-anton text-xl text-slate-400">VS</div>

          <div>
            <img src="/brand/team-blue.png" alt="" className="mx-auto h-12 w-12 object-contain" />
            <p className="mt-1 font-bold text-team-south">{teamBName}</p>
            <p className="mt-1 font-anton text-5xl text-team-south">{fmtPts(totals.B)}</p>
          </div>
        </div>

        {/* Reaching the winning number can't be undone - say so, even with
            rounds still to play (a 13.5 - 2.5 trip used to read as an open race). */}
        {(() => {
          const win = trip.winningNumber;
          if (!(win > 0)) return null;
          const leader = totals.A >= win - 1e-9 ? teamAName : totals.B >= win - 1e-9 ? teamBName : null;
          // Every point played and level: the playoff hole decides it.
          if (!leader && remaining <= 0 && Math.abs(totals.A - totals.B) < 1e-9 && totals.A > 0) {
            return (
              <p className="mt-4 rounded-xl bg-gold/15 p-3 text-center text-sm font-black text-ink">
                {trip.playoffWinner
                  ? `🏆 ${trip.playoffWinner === "A" ? teamAName : teamBName} wins it in a playoff - level on ${fmtPts(totals.A)}.`
                  : `🤝 Level on ${fmtPts(totals.A)} - time for a playoff.`}
              </p>
            );
          }
          if (!leader) return null;
          return (
            <p className="mt-4 rounded-xl bg-gold/15 p-3 text-center text-sm font-black text-ink">
              🏆 {leader} {remaining > 0 ? "has clinched it" : "wins it"} - {fmtPts(Math.max(totals.A, totals.B))} points, {fmtPts(win)} needed.
            </p>
          );
        })()}

        <p className="mt-4 rounded-xl bg-sand-50 p-3 text-center text-sm font-semibold text-slate-600">
          {remaining > 0 ? `${fmtPts(remaining)} point${remaining === 1 ? "" : "s"} remaining` : "All points played"} · {winLine}
          {/* "Retains" only means something when someone is defending the trophy. */}
          {trip.defendingTeam ? ` · ${trip.defendingTeam === "A" ? teamAName : teamBName} keep the trophy on ${fmtPts(trip.retainNumber)}` : trip.retainNumber > 0 && trip.retainNumber < trip.winningNumber ? ` · ${fmtPts(trip.retainNumber)} each is a tie` : ""}
          {extra > 0 ? ` · includes ${Math.round(extra * 100) / 100} from Nassau presses` : ""}
        </p>
      </Card>
    </section>
  );
}