// Feed callouts for the newer games, from the engine: a skin won, a big
// carry-over, a Nassau leg settled, a press started. Worked out before and
// after a hole goes in, so each moment is posted once - by whichever group's
// score settled it.

import { matchState, skinsFor, type RoundInput } from "@/features/trip/scoring/engine";

/** "Nick takes", "Nick & Pete take". */
const verb = (who: string, one: string, many: string) => (/ & | and /.test(who) ? many : one);
/** End with one full stop, even after an initial ("Nick B."). */
const endSentence = (t: string) => (t.endsWith(".") ? t : `${t}.`);

export type GameMoment = { key: string; text: string };

const LEG = { front: "the front nine", back: "the back nine", overall: "the overall" } as const;

const lower = (x: string) => x.charAt(0).toLowerCase() + x.slice(1);
const upper = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);

export function gameMoments(
  before: RoundInput,
  after: RoundInput,
  opts: { matchIds: string[]; nameOf: (playerId: string) => string }
): GameMoment[] {
  const out: GameMoment[] = [];
  const side = (ids: string[]) => ids.map(opts.nameOf).join(" & ");

  // Nassau legs and presses - this group's matches only.
  for (const m of after.matches.filter((x) => opts.matchIds.includes(x.id))) {
    const b = matchState(before, m);
    const a = matchState(after, m);
    if (!a.nassau || !b.nassau) continue;
    const names = { A: side(m.aPlayers), B: side(m.bPlayers) };
    for (const leg of ["front", "back", "overall"] as const) {
      const pb = b.nassau[leg];
      const pa = a.nassau[leg];
      if (pb.winner || !pa.winner) continue;
      out.push({
        key: `nassau_${leg}`,
        text:
          pa.winner === "T"
            ? endSentence(`${upper(LEG[leg])} is halved - ${names.A} v ${names.B}`)
            : `${names[pa.winner]} ${verb(names[pa.winner], "takes", "take")} ${LEG[leg]} ${pa.label.replace(/^Won /, "")}.`,
      });
    }
    for (const p of a.nassau.presses.slice(b.nassau.presses.length)) {
      out.push({
        key: "nassau_press",
        text: `Press! ${names.A} v ${names.B} - a new bet from hole ${p.startHole} to the end of the ${p.nine} nine.`.replace(/\.\. /g, ". "),
      });
    }
  }

  // Skins settled on this hole (a round-wide pot is settled by the last group through).
  for (const sg of after.sideGames ?? []) {
    if (sg.kind !== "skins") continue;
    const sb = skinsFor(before, sg);
    const sa = skinsFor(after, sg);
    sa.pots.forEach((pot, i) => {
      const had = new Set((sb.pots[i]?.holes ?? []).map((h) => h.hole));
      for (const h of pot.holes) {
        if (had.has(h.hole)) continue;
        if (h.winner) {
          out.push({
            key: "skin_won",
            text:
              h.value > 1
                ? `💰 ${opts.nameOf(h.winner)} wins the skin on ${h.hole} - worth ${h.value} after the carry-over.`
                : `💰 ${opts.nameOf(h.winner)} wins the skin on ${h.hole}.`,
          });
        } else if (h.carried && h.value + 1 >= 3) {
          out.push({ key: "skin_carry", text: `Hole ${h.hole} tied - ${h.value + 1} skins now ride on the next hole.` });
        }
      }
    });
  }
  return out;
}
