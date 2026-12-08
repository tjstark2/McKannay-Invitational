"use client";

// "How it works" for a round: the game, your match, everyone's strokes and the
// rules that change scores - written from the round's real settings. It pops
// up by itself the first time someone opens the round on a phone, then lives
// behind a button.

import { useEffect, useState } from "react";
import { gameSummary, GAME_NAMES, maxScoreLine, sideGameSummary, styleName } from "@/features/trip/scoring/howItWorks";
import { isAnyOverlayOpen, setOverlayOpen } from "@/features/trip/tour/overlayState";
import { strokesSentence, type EngineGroup, type EngineMatch, type MaxScore, type SideGame } from "@/features/trip/scoring/engine";

const seenKey = (roundId: string) => `tb-how-it-works-${roundId}`;

export function RoundHowItWorks({
  roundId,
  roundTitle,
  game,
  points,
  groupPlayers,
  strokes,
  holesInPlay = 18,
  maxScore,
  myPlayerId,
  bonusNet,
  matches,
  sideGames = [],
  fieldSize,
  netPlaceValue,
  autoOpen = true,
}: {
  /** Individual net: points each scoring place is worth (default 1). */
  netPlaceValue?: number | null;
  roundId: string;
  roundTitle: string;
  game: EngineGroup;
  points?: number;
  groupPlayers: { id: string; name: string }[];
  strokes: Record<string, Record<number, number>>;
  /** 9 or 18 - so a 9-hole round can say "on every hole". */
  holesInPlay?: number;
  maxScore: MaxScore;
  myPlayerId: string | null;
  bonusNet: number;
  matches: EngineMatch[];
  /** Bonus games everyone plays this round. */
  sideGames?: SideGame[];
  /** Everyone playing the round, for "top half (N)". */
  fieldSize?: number;
  /** Pop up by itself the first time (off before the round, so it's there when scoring opens). */
  autoOpen?: boolean;
}) {
  const [open, setOpen] = useState(false);
  // Gross games (handicaps off): no dots, no "net" talk.
  const anyStrokes = Object.values(strokes).some((byHole) => Object.values(byHole ?? {}).some((v) => v !== 0));

  // First time only, and never on top of the app tour, the tournament
  // rundown, or a takeover - it waits its turn, then opens.
  useEffect(() => {
    if (!autoOpen) return;
    try {
      if (window.localStorage.getItem(seenKey(roundId))) return;
    } catch {
      return; /* private mode: just don't auto-open */
    }
    let timer: ReturnType<typeof setTimeout> | null = null;
    const tryOpen = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        let touring = false;
        try {
          touring = Boolean(window.sessionStorage.getItem("tb_spot"));
        } catch {
          /* fine */
        }
        if (touring || isAnyOverlayOpen()) return;
        setOpen(true);
        window.removeEventListener("tb-tour-change", tryOpen);
        window.removeEventListener("tb-overlay-change", tryOpen);
      }, 900);
    };
    window.addEventListener("tb-tour-change", tryOpen);
    window.addEventListener("tb-overlay-change", tryOpen);
    tryOpen();
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener("tb-tour-change", tryOpen);
      window.removeEventListener("tb-overlay-change", tryOpen);
    };
  }, [roundId, autoOpen]);

  useEffect(() => {
    if (!open) return;
    setOverlayOpen(`roundHow-${roundId}`, true);
    return () => setOverlayOpen(`roundHow-${roundId}`, false);
  }, [open, roundId]);

  function close() {
    setOpen(false);
    try {
      window.localStorage.setItem(seenKey(roundId), "1");
    } catch {
      /* fine */
    }
  }

  const nameOf = (id: string) => groupPlayers.find((p) => p.id === id)?.name ?? "";
  const mine = matches.find((m) => myPlayerId && [...m.aPlayers, ...m.bPlayers].includes(myPlayerId)) ?? matches[0];
  const title = `${GAME_NAMES[game.format] ?? "Round"}${
    game.format === "net_score" || game.format === "stableford" || game.format === "casual" ? "" : `, ${styleName(game.style)}`
  }${sideGames.length ? ` + ${sideGames.length} bonus` : ""}`;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full items-center justify-between rounded-2xl border-[1.5px] border-fairway-900/20 bg-white px-4 py-3 text-left"
      >
        <span>
          <span className="block text-xs font-black uppercase tracking-wide text-slate-500">How it works</span>
          <span className="block text-[14px] font-black text-ink">{title}</span>
        </span>
        <span className="text-[13px] font-black text-fairway-900">Open</span>
      </button>

      {open ? (
        <div className="fixed inset-0 z-[170] flex items-end justify-center bg-black/60 sm:items-center" onClick={close}>
          <div
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label={`How ${roundTitle} works`}
          >
            <p className="text-xs font-black uppercase tracking-wide text-slate-500">How it works</p>
            <h2 className="mt-1 font-anton text-2xl tracking-tight text-ink">{roundTitle}: {title}</h2>

            <p className="mt-3 text-[14px] leading-6 text-slate-700">{gameSummary({ ...game, placeValue: netPlaceValue ?? undefined }, points)}</p>
            {game.format === "net_score" && fieldSize && fieldSize >= 2 ? (
              <p className="mt-2 text-[14px] font-bold leading-6 text-fairway-900">
                {(() => {
                  const places = Math.floor(fieldSize / 2);
                  const v = netPlaceValue && netPlaceValue > 0 ? netPlaceValue : 1;
                  return `The ${places} lowest nets score ${v === 1 ? "a point" : `${v} points`} each for their team - ${Math.round(places * v * 100) / 100} points in all.`;
                })()}
              </p>
            ) : null}

            {mine && mine.aPlayers.length && mine.bPlayers.length ? (
              <div className="mt-3 rounded-2xl bg-[#f7f6f1] p-3">
                <p className="text-xs font-black uppercase tracking-wide text-slate-500">
                  {/* An organizer looking at another group's card isn't in this match. */}
                  {myPlayerId && [...mine.aPlayers, ...mine.bPlayers].includes(myPlayerId) ? "Your match" : "This match"}
                </p>
                <p className="mt-1 text-[14px] font-black text-ink">
                  {mine.aPlayers.map(nameOf).join(" & ")} vs {mine.bPlayers.map(nameOf).join(" & ")}
                </p>
                {mine.aPlayers.length !== mine.bPlayers.length && Math.min(mine.aPlayers.length, mine.bPlayers.length) === 1 ? (
                  <p className="mt-1 text-[12.5px] leading-5 text-slate-600">
                    {(() => {
                      const solo = (mine.aPlayers.length === 1 ? mine.aPlayers : mine.bPlayers)[0];
                      // What a lone player is up against depends on the game.
                      const theirs =
                        game.format === "scramble" || game.format === "alternate_shot"
                          ? "team ball"
                          : game.format === "shamble" || game.format === "best_ball"
                          ? "better ball"
                          : "score";
                      return solo === myPlayerId
                        ? `The teams are uneven, so you play your own ball against their ${theirs}, with your full strokes.`
                        : `The teams are uneven, so ${nameOf(solo)} plays alone against your pair's ${theirs}.`;
                    })()}
                  </p>
                ) : null}
              </div>
            ) : null}

            <div className="mt-3 rounded-2xl bg-[#f7f6f1] p-3">
              <p className="text-xs font-black uppercase tracking-wide text-slate-500">Strokes</p>
              {game.allowancePct === 0 ? (
                <p className="mt-1 text-[13px] leading-5 text-slate-700">Handicaps are off for this game - nobody gets strokes, gross scores count.</p>
              ) : game.format === "scramble" || game.format === "alternate_shot"
                ? matches.flatMap((m) =>
                    [m.aPlayers, m.bPlayers].map((ids, i) => (
                      <p key={`${m.id}-${i}`} className="mt-1 text-[13px] leading-5 text-slate-700">
                        {strokesSentence(ids.map(nameOf).join(" & "), strokes[ids[0]] ?? {}, holesInPlay)}
                      </p>
                    ))
                  )
                : groupPlayers.map((p) => (
                    <p key={p.id} className="mt-1 text-[13px] leading-5 text-slate-700">
                      {strokesSentence(p.id === myPlayerId ? "You" : p.name, strokes[p.id] ?? {}, holesInPlay).replace(/^You gets/, "You get").replace(/^You plays/, "You play")}
                    </p>
                  ))}
              {anyStrokes ? (
                <p className="mt-2 text-[11px] font-semibold text-slate-500">A dot on the scorecard marks each hole where a stroke applies.</p>
              ) : null}
            </div>

            <ul className="mt-3 space-y-1.5 text-[13px] leading-5 text-slate-700">
              {maxScoreLine(maxScore) ? <li>• {maxScoreLine(maxScore)}</li> : null}
              {bonusNet > 0 ? (
                <li>• Bonus: individual net runs across everyone today - the lowest {bonusNet} net cards score a point each for their team.</li>
              ) : null}
              {sideGames.map((sg) => (
                <li key={sg.kind}>• {sideGameSummary(sg, fieldSize)}</li>
              ))}
              <li>
                • {game.format === "scramble" || game.format === "alternate_shot" ? "Enter each side's score" : "Enter your gross"} on every hole -{" "}
                {anyStrokes ? "the app works out the net, the match and the points." : "the app works out the match and the points."}
              </li>
              <li>• Keep scoring every hole, even once your match is decided. House rules are on the Rules screen.</li>
            </ul>

            <button type="button" onClick={close} className="mt-4 w-full rounded-2xl bg-fairway-900 px-4 py-3.5 font-black text-white">
              Got it - let&apos;s play
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
