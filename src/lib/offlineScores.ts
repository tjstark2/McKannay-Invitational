"use client";

// Golf courses have terrible signal. A score typed on the 7th green has to
// survive a dead zone, a locked phone and a browser tab the OS decided to
// evict - so every hole score is written to localStorage first and pushed to
// Supabase after, with anything that failed retried on reconnect.
//
// The queue is keyed by round+player+hole, so re-entering the same hole
// replaces the pending write rather than stacking up duplicates.

import type { SupabaseClient } from "@supabase/supabase-js";

export type QueuedScore = {
  roundId: string;
  playerId: string;
  hole: number;
  strokes: number;
  enteredBy: string | null;
  queuedAt: number;
};

const KEY = "tb_pending_hole_scores";

function readAll(): QueuedScore[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QueuedScore[]) : [];
  } catch {
    return [];
  }
}

function writeAll(list: QueuedScore[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* storage full or blocked - the write still went to the network */
  }
}

const idOf = (s: { roundId: string; playerId: string; hole: number }) =>
  `${s.roundId}:${s.playerId}:${s.hole}`;

// Each queued write gets a ticket. Two writes for the same hole can be in
// flight at once (a fix typed while the queue is still draining), so clearing
// or re-sending is only allowed for the exact write it belongs to - otherwise
// an older number could land last and undo the fix.
let lastTicket = 0;
function nextTicket(): number {
  const now = Date.now();
  lastTicket = now > lastTicket ? now : lastTicket + 1;
  return lastTicket;
}

/**
 * Put a score in the queue (replacing any pending write for the same hole).
 * Returns its ticket - pass it to dequeueScore so only this write is cleared.
 */
export function enqueueScore(score: Omit<QueuedScore, "queuedAt">): number {
  const ticket = nextTicket();
  const list = readAll().filter((s) => idOf(s) !== idOf(score));
  list.push({ ...score, queuedAt: ticket });
  writeAll(list);
  return ticket;
}

/**
 * Clear a pending write. With a ticket, only that exact write is cleared - a
 * newer score for the same hole typed in the meantime stays queued.
 */
export function dequeueScore(
  score: {
    roundId: string;
    playerId: string;
    hole: number;
  },
  ticket?: number
): void {
  writeAll(readAll().filter((s) => idOf(s) !== idOf(score) || (ticket !== undefined && s.queuedAt !== ticket)));
}

/** The write currently queued for a hole, if any. */
function currentFor(item: { roundId: string; playerId: string; hole: number }): QueuedScore | undefined {
  return readAll().find((s) => idOf(s) === idOf(item));
}

export function pendingCount(roundId?: string): number {
  const list = readAll();
  return roundId ? list.filter((s) => s.roundId === roundId).length : list.length;
}

export function pendingScores(roundId?: string): QueuedScore[] {
  const list = readAll();
  return roundId ? list.filter((s) => s.roundId === roundId) : list;
}

// One drain at a time. Coming back online, the tab becoming visible and the
// 30-second timer can all fire together.
let flushing: Promise<{ sent: number; remaining: number }> | null = null;

/**
 * Try to push everything pending. Returns how many made it. Anything that
 * fails stays queued for the next attempt, so this is safe to call often.
 */
export function flushQueue(
  supabase: SupabaseClient,
  roundId?: string
): Promise<{ sent: number; remaining: number }> {
  if (flushing) return flushing;
  flushing = drain(supabase, roundId).finally(() => {
    flushing = null;
  });
  return flushing;
}

async function drain(
  supabase: SupabaseClient,
  roundId?: string
): Promise<{ sent: number; remaining: number }> {
  const all = readAll();
  const mine = roundId ? all.filter((s) => s.roundId === roundId) : all;
  let sent = 0;

  for (const snap of mine) {
    // The list above is a snapshot. If this hole was re-entered since (or
    // already sent by the card itself), send what's queued now - or nothing.
    const item = currentFor(snap);
    if (!item) continue;
    const { error } = await supabase.from("hole_scores").upsert(
      {
        round_id: item.roundId,
        player_id: item.playerId,
        hole_number: item.hole,
        strokes: item.strokes,
        entered_by: item.enteredBy,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "round_id,player_id,hole_number" }
    );
    if (!error) {
      dequeueScore(item, item.queuedAt);
      sent += 1;
      // A newer number for this hole was typed while that write was in the
      // air. Send it again so it is the one that lands last.
      const newer = currentFor(item);
      if (newer && newer.queuedAt !== item.queuedAt) {
        const again = await supabase.from("hole_scores").upsert(
          {
            round_id: newer.roundId,
            player_id: newer.playerId,
            hole_number: newer.hole,
            strokes: newer.strokes,
            entered_by: newer.enteredBy,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "round_id,player_id,hole_number" }
        );
        if (!again.error) dequeueScore(newer, newer.queuedAt);
      }
      continue;
    }
    // A refusal is permanent - the round is finished, or the card is signed.
    // Retrying that forever would drain the battery and never succeed, so drop
    // it. Anything else (no signal, timeout) stays queued for the next try.
    const permanent =
      error.code === "23514" ||
      /finished|signed|violates|check constraint/i.test(error.message ?? "");
    if (permanent) {
      dequeueScore(item, item.queuedAt);
      continue;
    }
    // Network problem: stop here and try the whole queue again later.
    break;
  }
  return { sent, remaining: pendingCount(roundId) };
}
