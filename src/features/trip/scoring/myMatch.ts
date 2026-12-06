// The big line at the top of Home during a round, from MY side.
//
// Home used to turn every match into "N up / N down", so stroke play read
// "2 up" for two shots, a Nassau showed no legs, and a finished match still
// read "3 up" instead of saying whether you'd won it.

import type { MatchState } from "@/features/trip/scoring/engine";

export type MyMatchLine = { big: string; tone: "good" | "bad" | "even"; done: boolean };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function myMatchLine(st: MatchState | null, mySide: "A" | "B" | null): MyMatchLine {
  if (!st || !mySide) return { big: "Not started", tone: "even", done: false };
  const flip = mySide === "B";

  if (st.winner) {
    if (st.winner === "T") return { big: "Halved", tone: "even", done: true };
    const mine = st.winner === mySide;
    const label = st.label || "";
    const tail = label.replace(/^Won\s*/i, "").trim();
    return { big: `${mine ? "Won" : "Lost"}${tail ? ` ${tail}` : ""}`, tone: mine ? "good" : "bad", done: true };
  }

  if (st.thru === 0) return { big: "Not started", tone: "even", done: false };

  // Nassau: the overall match is the headline; the legs sit underneath.
  const standing = st.style === "nassau" && st.nassau ? st.nassau.overall.standing : st.standing;
  const s = flip ? -standing : standing;

  if (st.style === "stroke") {
    if (s === 0) return { big: "Level", tone: "even", done: false };
    return {
      big: `${plural(Math.abs(s), "shot", "shots")} ${s > 0 ? "ahead" : "behind"}`,
      tone: s > 0 ? "good" : "bad",
      done: false,
    };
  }

  if (s === 0) return { big: "All square", tone: "even", done: false };
  const suffix = st.style === "nassau" ? " overall" : "";
  return { big: `${Math.abs(s)} ${s > 0 ? "up" : "down"}${suffix}`, tone: s > 0 ? "good" : "bad", done: false };
}

/** Nassau legs from my side: "Front: 1 up · Back: All square". */
export function myNassauLegs(st: MatchState | null, mySide: "A" | "B" | null): string | null {
  if (!st?.nassau || !mySide) return null;
  const flip = mySide === "B";
  const leg = (name: string, p: { thru: number; standing: number; winner: "A" | "B" | "T" | null; label: string }) => {
    if (p.winner === "T") return `${name}: halved`;
    if (p.winner) {
      const tail = p.label.replace(/^Won\s*/i, "").trim();
      return `${name}: ${p.winner === mySide ? "won" : "lost"}${tail ? ` ${tail}` : ""}`;
    }
    if (p.thru === 0) return null;
    const s = flip ? -p.standing : p.standing;
    return `${name}: ${s === 0 ? "all square" : `${Math.abs(s)} ${s > 0 ? "up" : "down"}`}`;
  };
  const parts = [leg("Front", st.nassau.front), leg("Back", st.nassau.back)];
  for (const p of st.nassau.presses ?? []) parts.push(leg(`Press from ${p.startHole}`, p));
  const out = parts.filter(Boolean);
  return out.length ? out.join(" · ") : null;
}
