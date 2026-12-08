// Plain-English rules, written from a round's ACTUAL settings - so what a
// player reads can never disagree with how the round is scored. Used by the
// "How it works" card, the Rules screen, match pages, setup review and the
// organizer guide.

import {
  officialAllowance,
  officialTeamSplit,
  sideGameAllowance,
  type EngineGroup,
  type MaxScore,
  type ScoringStyle,
  type SideGame,
} from "@/features/trip/scoring/engine";

export const GAME_NAMES: Record<string, string> = {
  match_play: "Singles",
  best_ball: "Best ball",
  scramble: "Scramble",
  alternate_shot: "Alternate shot",
  shamble: "Shamble",
  net_score: "Individual net",
  stableford: "Stableford",
  casual: "Casual round",
};

export const SIDE_GAME_NAMES: Record<SideGame["kind"], string> = {
  net: "Individual net",
  stableford: "Stableford",
  skins: "Skins",
};

export function styleName(style: ScoringStyle): string {
  return style === "match" ? "match play" : style === "nassau" ? "Nassau" : "stroke play";
}

/** "Handicaps on: 90% (official)" / "Handicaps on: 80% (custom)" / "Handicaps off - gross scores". */
export function allowanceChip(format: string, style: ScoringStyle, pct: number): { text: string; tone: "ok" | "custom" | "off" } {
  if (format === "scramble") {
    return pct === 0 ? { text: "Handicaps off - gross scores", tone: "off" } : { text: "Team handicap (official split)", tone: "ok" };
  }
  if (pct === 0) return { text: "Handicaps off - gross scores", tone: "off" };
  const official = officialAllowance(format, style);
  const what = format === "alternate_shot" ? " of each pair's combined handicap" : "";
  return pct === official
    ? { text: `Handicaps on: ${pct}%${what} (official)`, tone: "ok" }
    : { text: `Handicaps on: ${pct}%${what} (custom - official is ${official}%)`, tone: "custom" };
}

/** What the allowance does, in one line. */
export function allowanceExplainer(format: string, totals = false): string {
  if (totals) {
    if (format === "net_score") return "Each player gets this share of their own course handicap, taken off their total.";
    if (format === "best_ball") return "Each player's course handicap is cut to this share; a pair plays off the average of its two, and the side with more takes the difference off its total.";
    if (format === "scramble") return "Each side gets a team handicap from its players' course handicaps; the higher side takes the difference off its total.";
    if (format === "alternate_shot") return "Each pair's handicap is this share of their two course handicaps added together; the higher pair takes the difference off its total.";
    return "Each player's course handicap is cut to this share; the higher handicap takes the difference off their total.";
  }
  if (format === "net_score" || format === "stableford") return "Each player gets this share of their own course handicap as strokes, on the hardest holes first.";
  if (format === "scramble") return "Each side gets a team handicap from its players' course handicaps; the higher side gets the difference.";
  if (format === "alternate_shot") return "Each pair's handicap is this share of their two course handicaps added together; the higher pair gets the difference, on the hardest holes.";
  return "Each player's course handicap is cut to this share; the best player in the match plays off 0 and the others get the difference, on the hardest holes.";
}

export function maxScoreLine(m: MaxScore | undefined): string | null {
  if (m === "double_par") return "Max score: double par on any hole. Tap Pick up to move on.";
  if (m === "net_double_bogey") return "Max score: net double bogey (par + 2 + your strokes on the hole). Tap Pick up to move on.";
  return null;
}

/** How a head-to-head game is won, for its style. */
function winLine(style: ScoringStyle, matchText: string, strokeText: string): string {
  if (style === "nassau")
    return `${matchText.replace(/\.$/, "")}. It's three matches at once - the front 9, the back 9 and the full 18 - each worth a third of the points.`;
  return style === "match" ? matchText : strokeText;
}

/** One paragraph describing a group's game. */
export function gameSummary(
  g: Pick<EngineGroup, "format" | "style" | "allowancePct" | "minUses" | "partnerPick" | "teamSplit"> & { presses?: boolean; placeValue?: number },
  points?: number,
  /** Free (basic) scoring: one total per side, so no holes to win. */
  totals = false
): string {
  const parts: string[] = [];
  const style = g.style;
  if (totals && (g.format === "match_play" || g.format === "best_ball" || g.format === "scramble" || g.format === "alternate_shot")) {
    parts.push(
      g.format === "match_play"
        ? "Singles: you against one opponent. Each of you enters your total for the round, the higher handicap takes the difference in strokes off their total, and the lower net total wins."
        : g.format === "best_ball"
          ? "Best ball on totals: your pair enters one total for the round. The pair's handicap is the average of your two, the side with more takes the difference off its total, and the lower net total wins."
          : g.format === "scramble"
            ? "Scramble: everyone on your side hits, you pick the best shot and all play from there. One total per side for the round; the side with the bigger team handicap takes the difference off, and the lower net total wins."
            : "Alternate shot: you and your partner play one ball, taking turns, and alternate tee shots. One total per pair for the round; the pair with the bigger handicap takes the difference off, and the lower net total wins."
    );
  } else if (g.format === "match_play") {
    parts.push(
      winLine(
        style,
        `Singles, ${styleName(style)}: you against one opponent. Win more holes than them - it's decided as soon as one side can't catch up, but keep scoring every hole.`,
        "Singles, stroke play: you against one opponent. Lowest net total over the round wins."
      )
    );
  } else if (g.format === "best_ball") {
    parts.push(
      winLine(
        style,
        `Best ball, ${styleName(style)}: you and your partner each play your own ball. On each hole your better net counts. Win more holes than the other pair.`,
        "Best ball, stroke play: you and your partner each play your own ball. Your better net on each hole adds up to your score. Lowest total wins."
      )
    );
    if (g.minUses > 0) {
      parts.push(
        g.partnerPick === "team"
          ? `Each partner's score must count on at least ${g.minUses} holes. You pick whose score counts on each hole (the better net is pre-selected); the app tracks it and locks a pick in when someone is running out of holes.`
          : `Each partner's score must count on at least ${g.minUses} holes. The app counts the better net and locks a partner in when they're running out of holes.`
      );
    }
  } else if (g.format === "alternate_shot") {
    parts.push(
      winLine(
        style,
        `Alternate shot, ${styleName(style)}: you and your partner play one ball, taking turns to hit it. You pick who tees off on hole 1, then you alternate - one of you drives the odd holes, the other the even ones. One score per pair. Win more holes.`,
        "Alternate shot, stroke play: you and your partner play one ball, taking turns to hit it, and alternate tee shots. One score per pair. Lowest total wins."
      )
    );
  } else if (g.format === "shamble") {
    parts.push(
      winLine(
        style,
        `Shamble, ${styleName(style)}: everyone on your side tees off, you pick the best drive, then each of you plays your own ball from there into the hole. Your better net on each hole counts. Win more holes.`,
        "Shamble, stroke play: everyone tees off, you pick the best drive, then each plays their own ball in. Your better net on each hole adds up to your score. Lowest total wins."
      )
    );
    if (g.minUses > 0) parts.push(`Each player's drive must be used at least ${g.minUses} times - tap whose drive you used on each hole.`);
  } else if (g.format === "scramble") {
    parts.push(
      winLine(
        style,
        `Scramble, ${styleName(style)}: everyone on your side hits, you pick the best shot and all play from there. One score per side. Win more holes.`,
        "Scramble, stroke play: everyone on your side hits, you pick the best shot and all play from there. One score per side. Lowest total wins."
      )
    );
    if (g.minUses > 0) parts.push(`Each player's drive must be used at least ${g.minUses} times - tap whose drive you used on each hole.`);
  } else if (g.format === "net_score") {
    const v = Number(g.placeValue ?? 0);
    parts.push(
      v > 0 && v !== 1
        ? `Individual net: everyone plays their own ball and is ranked by net total. The lowest cards (the top half of the field) score ${v} points each for their team.`
        : "Individual net: everyone plays their own ball and is ranked by net total. The lowest cards (the top half of the field) score a point each for their team."
    );
  } else if (g.format === "stableford") {
    parts.push(
      "Stableford: everyone plays their own ball and scores points on each hole from their net score - par 2, birdie 3, eagle 4, bogey 1, net double bogey or worse 0. Most points wins, and the top cards score a point for their team. Once you can't score on a hole, pick up."
    );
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
          : `Team handicap: ${officialTeamSplit(2).map((x) => `${Math.round(x * 100)}%`).join(" + ")} of the two course handicaps (low + high) for a pair, 20/15/10% for three, 25/20/15/10% for four.`
    );
  } else if (g.format === "alternate_shot") {
    parts.push(
      g.allowancePct === 0
        ? "No handicaps - gross scores."
        : `Each pair's handicap is ${g.allowancePct}% of the two course handicaps added together${g.allowancePct === 50 ? " (official)" : ""}; the higher pair gets the difference.`
    );
  } else if (g.format !== "casual") {
    parts.push(g.allowancePct === 0 ? "No handicaps - gross scores." : `Handicaps at ${g.allowancePct}%${!totals && g.allowancePct === officialAllowance(g.format, style) ? " (official)" : ""}.`);
  }
  if (style === "nassau" && g.presses) parts.push("Automatic presses: when a side goes 2 down, a new bet starts on the next hole and runs to the end of that nine, worth the same as a leg.");
  if (points != null && g.format !== "net_score" && g.format !== "stableford" && g.format !== "casual") {
    parts.push(
      style === "nassau"
        ? `${points} point${points === 1 ? "" : "s"} per match (${fmtPts(points / 3)} each for front, back and overall).`
        : `${points} point${points === 1 ? "" : "s"} per match.`
    );
  }
  return parts.join(" ");
}

function fmtPts(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

/** One line for a bonus game. */
export function sideGameSummary(sg: SideGame, players?: number): string {
  const hcp =
    sg.allowancePct === 0
      ? "No handicaps."
      : `Handicaps at ${sg.allowancePct}%${sg.allowancePct === sideGameAllowance(sg.kind) ? " (official)" : ""}${sg.kind === "skins" ? ", off the lowest in the pot" : ""}.`;
  if (sg.kind === "skins") {
    const pot = sg.scope === "group" ? "Each tee time is its own pot." : "One pot for the whole round.";
    const carry = sg.carryOver === false ? "A tied hole's skin is lost." : "A tied hole carries its skin to the next.";
    const pts = sg.points === "per_skin" ? "Each skin is worth a point for your team." : "Skins are bragging rights - no team points.";
    return `Bonus skins: the lowest net score on a hole wins a skin - but only if nobody ties it. ${carry} ${pot} ${hcp} ${pts}`;
  }
  const count =
    sg.points === "none"
      ? "Bragging rights - no team points."
      : typeof sg.points === "number"
        ? `The top ${sg.points} score a point for their team.`
        : `The top half${players ? ` (${Math.floor(players / 2)})` : ""} score a point for their team.`;
  if (sg.kind === "stableford")
    return `Bonus Stableford: everyone also scores points from their net score on each hole (par 2, birdie 3, bogey 1, worse 0). ${hcp} ${count}`;
  return `Bonus individual net: everyone is also ranked on their own net total, whatever their match. ${hcp} ${count}`;
}
