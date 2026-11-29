// What stops a round being played - ONE list, used by the server (which holds
// a round shut and tells the organizer why) and by the organizer's checklist
// and banner (which say it in advance). Readiness is per round: Saturday's
// matchups needn't exist while Thursday is being played.

import { isMatchFormat } from "@/features/trip/scoring/engine";

export type ReadinessInput = {
  /** Hole-by-hole tournaments need every hole's par and stroke index. */
  holeByHole: boolean;
  roundDate: string | null;
  courseId: string | null;
  /** The course's holes, or null when not loaded. */
  courseHoles: { si: number }[] | null;
  teeTimes: { id: string; time: string; playerIds: string[] }[];
  /** Each tee time's game (defaults to the round's). */
  formatOf: (teeTimeId: string) => string;
  /** Players with no match this round (net board only). */
  netOnly: string[];
  handicapOf: (playerId: string) => number | null | undefined;
  teamOf: (playerId: string) => "A" | "B" | null | undefined;
  /** The round's matches, as player id lists. */
  matches: { playerIds: string[] }[];
};

export type Problem = { key: string; text: string; tab: "rounds" | "courses" | "players" | "teams" };

const isClock = (t: string) => /^\s*\d{1,2}:\d{2}\s*(AM|PM)\s*$/i.test(t ?? "");

export function roundProblems(i: ReadinessInput): Problem[] {
  const out: Problem[] = [];
  if (!i.roundDate) out.push({ key: "date", text: "no date set", tab: "rounds" });
  if (!i.courseId) out.push({ key: "course", text: "no course", tab: "rounds" });
  else if (i.holeByHole && i.courseHoles) {
    const si = new Set(i.courseHoles.map((h) => h.si));
    if (i.courseHoles.length < 18 || si.size < 18) out.push({ key: "holes", text: "course hole data is incomplete", tab: "courses" });
  }
  const seated = i.teeTimes.flatMap((t) => t.playerIds);
  if (i.teeTimes.length === 0 || seated.length === 0) out.push({ key: "groups", text: "no tee times with players", tab: "rounds" });
  const badTimes = i.teeTimes.filter((t) => !isClock(t.time)).length;
  if (badTimes > 0) out.push({ key: "times", text: `${badTimes} tee time${badTimes === 1 ? " has" : "s have"} no valid time`, tab: "rounds" });
  const noHcp = seated.filter((id) => i.handicapOf(id) == null).length;
  if (noHcp > 0) out.push({ key: "handicaps", text: `${noHcp} player${noHcp === 1 ? "" : "s"} missing a handicap`, tab: "players" });
  // Every group playing a match game with both teams in it needs its matchups.
  const missing = i.teeTimes.filter((t) => {
    if (!isMatchFormat(i.formatOf(t.id))) return false;
    const ids = t.playerIds.filter((id) => !i.netOnly.includes(id));
    const a = ids.filter((id) => i.teamOf(id) === "A");
    const b = ids.filter((id) => i.teamOf(id) === "B");
    if (a.length === 0 || b.length === 0) return false;
    return !i.matches.some((m) => m.playerIds.some((p) => ids.includes(p)));
  });
  if (missing.length > 0) {
    out.push({
      key: "matchups",
      text: `matchups not built for ${missing.length === 1 ? `the ${missing[0].time} group` : `${missing.length} groups`}`,
      tab: "rounds",
    });
  }
  if (i.matches.some((m) => m.playerIds.length < 2)) out.push({ key: "matchups", text: "a matchup is missing players", tab: "rounds" });
  return out;
}
