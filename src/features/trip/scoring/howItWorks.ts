// Plain-English rules, written from a round's ACTUAL settings - so what a
// player reads can never disagree with how the round is scored. Used by the
// "How it works" card, the Rules screen, match pages and setup review.

import { officialAllowance, officialTeamSplit, type EngineGroup, type MaxScore } from "@/features/trip/scoring/engine";

export const GAME_NAMES: Record<string, string> = {
  match_play: "Singles",
  best_ball: "Best ball",
  scramble: "Scramble",
  net_score: "Individual net",
  casual: "Casual round",
};

export function styleName(style: "match" | "stroke"): string {
  return style === "match" ? "match play" : "stroke play";
}

/** "Handicaps on: 90% (official)" / "Handicaps on: 80% (custom)" / "Handicaps off - gross scores". */
export function allowanceChip(format: string, style: "match" | "stroke", pct: number): { text: string; tone: "ok" | "custom" | "off" } {
  if (format === "scramble") {
    return pct === 0 ? { text: "Handicaps off - gross scores", tone: "off" } : { text: "Team handicap (official split)", tone: "ok" };
  }
  if (pct === 0) return { text: "Handicaps off - gross scores", tone: "off" };
  const official = officialAllowance(format, style);
  return pct === official
    ? { text: `Handicaps on: ${pct}% (official)`, tone: "ok" }
    : { text: `Handicaps on: ${pct}% (custom - official is ${official}%)`, tone: "custom" };
}

/** What the allowance does, in one line. */
export function allowanceExplainer(format: string): string {
  if (format === "net_score") return "Each player gets this share of their own course handicap as strokes, on the hardest holes first.";
  if (format === "scramble") return "Each side gets a team handicap from its players' course handicaps; the higher side gets the difference.";
  return "Each player's course handicap is cut to this share; the best player in the match plays off 0 and the others get the difference, on the hardest holes.";
}

export function maxScoreLine(m: MaxScore | undefined): string | null {
  if (m === "double_par") return "Max score: double par on any hole. Tap Pick up to move on.";
  if (m === "net_double_bogey") return "Max score: net double bogey (par + 2 + your strokes on the hole). Tap Pick up to move on.";
  return null;
}

/** One paragraph describing a group's game. */
export function gameSummary(g: Pick<EngineGroup, "format" | "style" | "allowancePct" | "minUses" | "partnerPick" | "teamSplit">, points?: number): string {
  const parts: string[] = [];
  const style = g.style;
  if (g.format === "match_play") {
    parts.push(
      style === "match"
        ? "Singles, match play: you against one opponent. Win more holes than them - the match ends as soon as one side can't catch up."
        : "Singles, stroke play: you against one opponent. Lowest net total over the round wins."
    );
  } else if (g.format === "best_ball") {
    parts.push(
      style === "match"
        ? "Best ball, match play: you and your partner each play your own ball. On each hole your better net counts. Win more holes than the other pair."
        : "Best ball, stroke play: you and your partner each play your own ball. Your better net on each hole adds up to your score. Lowest total wins."
    );
    if (g.minUses > 0) {
      parts.push(
        g.partnerPick === "team"
          ? `Each partner's score must count on at least ${g.minUses} holes. You pick whose score counts on each hole (the better net is pre-selected); the app tracks it and locks a pick in when someone is running out of holes.`
          : `Each partner's score must count on at least ${g.minUses} holes. The app counts the better net and locks a partner in when they're running out of holes.`
      );
    }
  } else if (g.format === "scramble") {
    parts.push(
      style === "match"
        ? "Scramble, match play: everyone on your side hits, you pick the best shot and all play from there. One score per side. Win more holes."
        : "Scramble, stroke play: everyone on your side hits, you pick the best shot and all play from there. One score per side. Lowest total wins."
    );
    if (g.minUses > 0) parts.push(`Each player's drive must be used at least ${g.minUses} times - tap whose drive you used on each hole.`);
  } else if (g.format === "net_score") {
    parts.push("Individual net: everyone plays their own ball and is ranked by net total. The lowest cards score a point for their team.");
  } else {
    parts.push("Casual: just track scores - no points.");
  }

  if (g.format === "scramble") {
    const split = g.teamSplit && g.teamSplit.length ? g.teamSplit : null;
    parts.push(
      g.allowancePct === 0
        ? "No handicaps - gross scores."
        : split
          ? `Team handicap: ${split.map((x) => `${Math.round(x * 100)}%`).join(" / ")} of the course handicaps, low to high.`
          : `Team handicap: ${officialTeamSplit(2).map((x) => `${Math.round(x * 100)}%`).join(" + ")} of the two course handicaps (low + high), or 25/20/15/10% for four.`
    );
  } else if (g.format !== "casual") {
    parts.push(g.allowancePct === 0 ? "No handicaps - gross scores." : `Handicaps at ${g.allowancePct}%${g.allowancePct === officialAllowance(g.format, style) ? " (official)" : ""}.`);
  }
  if (points != null && g.format !== "net_score" && g.format !== "casual") parts.push(`${points} point${points === 1 ? "" : "s"} per match.`);
  return parts.join(" ");
}
