"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase/client";
import { flushQueue, pendingScores } from "@/lib/offlineScores";
import { useTripState } from "@/features/trip/state/TripStateContext";
import { announceSigned } from "@/features/voting/signedSignal";
import { useAuth } from "@/features/auth/AuthContext";
import { PlayerAvatar } from "@/features/avatar/PlayerAvatar";
import type { Player } from "@/types";
import { notify } from "@/lib/notify";
import type { CourseHole } from "@/lib/supabase/courseHoles";

type HoleScore = { playerId: string; hole: number; strokes: number };

/** Light-hearted read on the round. Only shows what the card actually supports. */
export function deriveFunStats(
  allPlayers: Player[],
  holes: CourseHole[],
  scores: HoleScore[],
  /** Sides sharing one ball (scramble, alternate shot): credited as a pair. */
  sides: string[][] = []
): { title: string; line: string }[] {
  const parOf = new Map(holes.map((h) => [h.hole, h.par]));
  const out: { title: string; line: string }[] = [];
  const byPlayer = (pid: string) => scores.filter((s) => s.playerId === pid);
  // One entry per shared ball, named for the pair - "TJ made 10 pars" was the
  // pair's card in an alternate-shot round.
  const sideOf = (pid: string) => sides.find((sd) => sd.length > 1 && sd.includes(pid));
  const players = allPlayers.filter((p) => {
    const sd = sideOf(p.id);
    return !sd || sd[0] === p.id || !allPlayers.some((q) => q.id === sd[0]);
  });
  const nameOf = (pid: string) => {
    const sd = sideOf(pid);
    if (sd) return sd.map((id) => allPlayers.find((p) => p.id === id)?.name).filter(Boolean).join(" & ");
    return allPlayers.find((p) => p.id === pid)?.name ?? "Someone";
  };

  const count = (pid: string, test: (over: number, par: number, strokes: number) => boolean) =>
    byPlayer(pid).filter((s) => {
      const par = parOf.get(s.hole);
      if (!par) return false;
      return test(s.strokes - par, par, s.strokes);
    }).length;

  const top = (
    scorer: (pid: string) => number
  ): { id: string; value: number } | null => {
    let best: { id: string; value: number } | null = null;
    players.forEach((p) => {
      const v = scorer(p.id);
      if (v > 0 && (!best || v > best.value)) best = { id: p.id, value: v };
    });
    return best;
  };

  const snow = top((pid) => count(pid, (_o, _p, strokes) => strokes >= 8));
  if (snow)
    out.push({
      title: "Snowman King",
      line: `${nameOf(snow.id)} put up ${snow.value} eight${snow.value === 1 ? "" : "s"} or worse.`,
    });

  const trips = top((pid) => count(pid, (over) => over >= 3));
  if (trips)
    out.push({
      title: "Triple Club",
      line: `${nameOf(trips.id)} carded ${trips.value} triple${trips.value === 1 ? "" : "s"} or worse.`,
    });

  const par3s = top((pid) => count(pid, (over, par) => par === 3 && over >= 2));
  if (par3s)
    out.push({
      title: "Avoids Par 3s To Save Their Life",
      line: `${nameOf(par3s.id)} lost ${par3s.value} shot${par3s.value === 1 ? "" : "s"} or more on the short ones.`,
    });

  const birds = top((pid) => count(pid, (over) => over <= -1));
  if (birds)
    out.push({
      title: "Birdie Machine",
      line: `${nameOf(birds.id)} made ${birds.value} birdie${birds.value === 1 ? "" : "s"} or better.`,
    });

  const pars = top((pid) => count(pid, (over) => over === 0));
  if (pars)
    out.push({
      title: "Mr Steady",
      line: `${nameOf(pars.id)} made ${pars.value} par${pars.value === 1 ? "" : "s"}.`,
    });

  return out;
}

export function RoundConfirm({
  roundId,
  groupPlayers,
  holes,
  scores,
  strokesOn,
  netOf,
  capOn,
  onLocked,
}: {
  roundId: string;
  groupPlayers: Player[];
  holes: CourseHole[];
  scores: HoleScore[];
  strokesOn: (playerId: string, hole: number) => number;
  /**
   * The player's net from the round's engine - the same number as the live
   * board and the leaderboard. Without it (team-ball rounds) the net is the
   * gross less the side's strokes.
   */
  netOf?: (playerId: string) => number | null;
  /** The score that counts on a hole after the round's max-score cap. */
  capOn?: (playerId: string, hole: number, strokes: number) => number;
  onLocked?: () => void;
}) {
  const { user } = useAuth();
  const { upsertScore, votes, matches, rounds } = useTripState();
  const [confirmed, setConfirmed] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);

  const me = groupPlayers.find((p) => p.accountId && p.accountId === user?.id);
  // The vote can pop up on its own as soon as the card is in, before anyone
  // confirms. Once they've voted, the button is only about the card.
  const votedAlready = Boolean(user?.id && votes.some((v) => v.roundId === roundId && v.voterAccount === user.id));

  const load = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const { data } = await supabase
      .from("round_confirmations")
      .select("player_id")
      .eq("round_id", roundId);
    setConfirmed(((data ?? []) as { player_id: string }[]).map((r) => r.player_id));
  }, [roundId]);

  useEffect(() => {
    load();
  }, [load]);

  const sides = useMemo(() => {
    const rd = rounds.find((r) => r.id === roundId);
    const shared = (id: string) => {
      const f = rd?.gameOf?.[id]?.format ?? rd?.format;
      return f === "scramble" || f === "alternate_shot";
    };
    return matches
      .filter((m) => m.roundId === roundId)
      .flatMap((m) => [m.aPlayers, m.bPlayers])
      .filter((sd) => sd.length > 1 && sd.every(shared));
  }, [matches, rounds, roundId]);
  const fun = useMemo(() => deriveFunStats(groupPlayers, holes, scores, sides), [groupPlayers, holes, scores, sides]);

  const totals = groupPlayers.map((p) => {
    const mine = scores.filter((s) => s.playerId === p.id);
    // The totals that count - after the max-score cap - so the card matches
    // the leaderboard. The raw total is kept to explain the difference.
    const raw = mine.reduce((sum, s) => sum + s.strokes, 0);
    const gross = mine.reduce((sum, s) => sum + (capOn ? capOn(p.id, s.hole, s.strokes) : s.strokes), 0);
    const strokes = mine.reduce((sum, s) => sum + strokesOn(p.id, s.hole), 0);
    return { player: p, gross, raw, net: netOf?.(p.id) ?? gross - strokes };
  });

  const allConfirmed = groupPlayers.every((p) => confirmed.includes(p.id));

  // The database requires a front nine whenever a gross is set, so derive it
  // from the card rather than leaving it null.
  // A 9-hole round on the back nine has no holes 1-9: like the server, its
  // whole total stands in as the front nine (the database refuses a total
  // without one, which stopped those players confirming at all).
  const frontNineOf = (pid: string) => {
    const mine = scores.filter((s) => s.playerId === pid);
    const front = mine.filter((s) => s.hole <= 9);
    const count = (list: typeof mine) =>
      list.reduce((sum, s) => sum + (capOn ? capOn(pid, s.hole, s.strokes) : s.strokes), 0);
    if (mine.length === 0) return null;
    if (front.length === 0 || mine.length <= 9) return count(mine);
    return count(front);
  };

  async function signCard() {
    if (!me) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    // Scores saved on this phone in a dead spot have to reach the server
    // first. Signing locks the card, and a hole still waiting to send would
    // then be refused - the total would count it but the match wouldn't.
    if (pendingScores(roundId).length > 0) await flushQueue(supabase, roundId);
    const stuck = pendingScores(roundId).filter((q) => q.playerId === me.id).length;
    if (stuck > 0) {
      setBusy(false);
      return setError(
        `${stuck === 1 ? "Your last score hasn't" : `${stuck} of your scores haven't`} sent yet - this phone has no signal. Confirm again once you're back in signal.`
      );
    }
    // Publish the final gross BEFORE recording the signature. The database
    // locks a card once it is signed, so doing it the other way round would
    // lock this player out of their own total.
    const myGross = totals.find((t) => t.player.id === me.id)?.gross;
    const myFront = frontNineOf(me.id);
    if (myGross != null && myGross > 0) {
      const { error: se } = await supabase.from("score_entries").upsert(
        {
          round_id: roundId,
          player_id: me.id,
          gross_score: myGross,
          front_nine_score: myFront,
          entered_by: user?.id ?? null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "round_id,player_id" }
      );
      if (se) {
        setBusy(false);
        return setError(se.message);
      }
      // Tell the app about it too. Writing only to the database left the
      // in-memory state stale, so the awards vote never opened and the
      // leaderboard showed nothing - the score existed but nothing knew.
      upsertScore({
        roundId,
        playerId: me.id,
        grossScore: myGross,
        frontNineScore: myFront ?? undefined,
        enteredBy: user?.id ?? null,
      });
    }

    const { error: e } = await supabase.from("round_confirmations").upsert(
      { round_id: roundId, player_id: me.id, confirmed_by: user?.id ?? null },
      { onConflict: "round_id,player_id" }
    );
    setBusy(false);
    if (e) return setError(e.message);
    setShowPreview(false);
    // Tell the awards gate directly rather than hoping it notices.
    announceSigned(roundId);
    // If exactly one player is still to sign, that is now blocking the round.
    const after = [...confirmed, me.id];
    const waiting = groupPlayers.filter((p) => !after.includes(p.id));
    // At most two nudges per group: one when the first card is signed, one
    // for the last person holding it up. Every signature used to buzz
    // everyone still waiting - the last player got three.
    if (waiting.length === 1) {
      await notify({
        userIds: [waiting[0].accountId],
        title: "Your card is waiting",
        message: `Everyone else has confirmed. Check your card and vote for the awards.`,
        category: "my_card",
      });
    } else if (waiting.length > 1 && confirmed.length === 0) {
      await notify({
        userIds: waiting.map((p) => p.accountId),
        title: "Card ready to confirm",
        message: "Your round is in. Check your card and vote for the awards.",
        category: "my_card",
      });
    }
    await load();
    onLocked?.();
  }

  return (
    <div className="rounded-2xl border-2 border-fairway-900 bg-white p-4">
      <p className="font-anton text-2xl tracking-tight text-ink">Your round is in</p>
      <p className="mt-1 text-[13px] leading-5 text-slate-600">
        Everyone in the group confirms their card, then votes on four quick awards. Points post and the awards come out when the round closes.
      </p>

      <div className="mt-3 space-y-1.5">
        {groupPlayers.map((p) => {
          const done = confirmed.includes(p.id);
          const t = totals.find((x) => x.player.id === p.id);
          return (
            <div key={p.id} className="flex items-center gap-2 rounded-xl bg-[#f7f6f1] px-3 py-2">
              <PlayerAvatar avatarId={p.avatarId} emoji={p.avatarEmoji} name={p.name} size={26} playerId={p.id} />
              <span className="flex-1 text-[14px] font-black text-ink">{p.name}</span>
              <span className="text-[12px] font-bold text-slate-500">
                {t?.gross} gross · {t?.net} net
                {t && t.raw !== t.gross ? <span className="block text-right text-[10px] font-bold text-slate-400">{t.raw} before max score</span> : null}
              </span>
              <span className={`text-[12px] font-black ${done ? "text-emerald-700" : "text-slate-300"}`}>
                {done ? "confirmed" : "waiting"}
              </span>
            </div>
          );
        })}
      </div>

      {error ? <p className="mt-2 text-sm font-bold text-red-600">{error}</p> : null}

      {allConfirmed ? (
        <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-[13px] font-bold text-emerald-800">
          Everyone has confirmed. The points post when the round closes.
        </div>
      ) : me && !confirmed.includes(me.id) ? (
        <button
          type="button"
          onClick={() => setShowPreview(true)}
          className="mt-3 w-full rounded-2xl bg-fairway-900 px-4 py-3.5 font-black text-white"
        >
          {votedAlready ? "Confirm your card" : "Check your card and vote"}
        </button>
      ) : me ? (
        <p className="mt-3 text-[13px] font-bold text-slate-500">
          You're confirmed. Waiting on the rest of your group - it closes on its own if they don't.
        </p>
      ) : (
        <p className="mt-3 text-[13px] text-slate-500">Only players in this group can confirm this card.</p>
      )}

      {showPreview ? (
        <div className="fixed inset-0 z-[170] flex items-end justify-center bg-black/70 sm:items-center">
          <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 sm:rounded-3xl">
            <p className="font-anton text-2xl tracking-tight text-ink">How it went</p>

            <div className="mt-3 space-y-1">
              {totals.map((t) => (
                <div key={t.player.id} className="flex items-center gap-2 text-[14px]">
                  <span className="flex-1 font-black text-ink">{t.player.name}</span>
                  <span className="text-slate-500">
                    {t.gross} gross{t.raw !== t.gross ? ` (${t.raw} before max score)` : ""}
                  </span>
                  <span className="font-black text-fairway-900">{t.net} net</span>
                </div>
              ))}
            </div>

            {fun.length > 0 ? (
              <div className="mt-4 space-y-2">
                {fun.map((f) => (
                  <div key={f.title} className="rounded-xl bg-[#f7f6f1] p-2.5">
                    <p className="text-[11px] font-black uppercase tracking-wide text-accent-dark">{f.title}</p>
                    <p className="text-[13px] text-slate-600">{f.line}</p>
                  </div>
                ))}
              </div>
            ) : null}

            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-[13px] leading-5 text-amber-900">
              Confirming locks your scores for this round. Only an organizer can change them after.
            </div>

            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setShowPreview(false)}
                className="flex-1 rounded-2xl border-[1.5px] border-slate-300 px-4 py-3 font-black text-slate-600"
              >
                Go back
              </button>
              <button
                type="button"
                onClick={signCard}
                disabled={busy}
                className="flex-1 rounded-2xl bg-fairway-900 px-4 py-3 font-black text-white disabled:opacity-50"
              >
                {busy ? "Confirming…" : "Confirm my card"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
