import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

import {
  configureWebPush,
  flushHeldNotifications,
  getAdminClient,
  sweepConcludedVoting,
} from "@/lib/server/push";
import { runLifecycle } from "@/lib/server/roundEngine";
import { polishPendingAwards } from "@/lib/server/roundAwards";
import { logServerError } from "@/lib/server/errorLog";

/**
 * The heartbeat. Run it EVERY 10 MINUTES from cron-job.org - hourly is too
 * coarse, because a group's 30-minute tee warning and scoring opening 30
 * minutes before the first tee both need to land within a few minutes.
 *
 * Safe to run as often as you like: every step and every notification is
 * guarded so it happens exactly once.
 *
 *  1. The round engine - readiness checks, the night-before message, scoring
 *     opening on its own, per-group tee warnings, "your round is in", the
 *     close reminder, and closing the round (results, totals, confirmations,
 *     next round) when it is done.
 *  2. Voting results reveal for rounds that have concluded.
 *  3. Anything held overnight for quiet hours, now that morning has come.
 *  4. The AI pass over one freshly closed round's award lines. Last, and one
 *     round per tick, so a slow model can only ever use up spare time.
 *
 * Env: CRON_SECRET, VAPID keys, SUPABASE_SERVICE_ROLE_KEY.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization");
  if (secret && auth !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, error: "Not authorised." }, { status: 401 });
  }

  const admin = getAdminClient();
  if (!admin || !configureWebPush()) {
    return NextResponse.json({ ok: false, error: "Reminders aren't configured." }, { status: 500 });
  }

  // Each step is isolated, so one failure never stops the others running.
  const result = { lifecycle: 0, voting: 0, held: 0, awards: 0, errors: [] as string[] };

  try {
    result.lifecycle = await runLifecycle(admin);
  } catch (e) {
    result.errors.push(`lifecycle: ${e instanceof Error ? e.message : String(e)}`);
  }
  try {
    result.voting = await sweepConcludedVoting(admin);
  } catch (e) {
    result.errors.push(`voting: ${e instanceof Error ? e.message : String(e)}`);
  }
  try {
    result.held = await flushHeldNotifications(admin);
  } catch (e) {
    result.errors.push(`held: ${e instanceof Error ? e.message : String(e)}`);
  }

  try {
    result.awards = await polishPendingAwards(admin, 1);
  } catch (e) {
    result.errors.push(`awards: ${e instanceof Error ? e.message : String(e)}`);
  }

  // Anything that failed goes in the crash log too, so it's seen without
  // reading cron-job.org's history. Then tidy reports older than 30 days.
  for (const err of result.errors) await logServerError(admin, "cron", new Error(err));
  // Heartbeat for tourneybirdie.com/setup: proves the 10-minute job is running.
  try {
    await admin.from("system_status").upsert(
      { key: "cron", value: { errors: result.errors.slice(0, 20) }, updated_at: new Date().toISOString() },
      { onConflict: "key" }
    );
  } catch {
    /* table not created yet */
  }
  try {
    await admin
      .from("error_log")
      .delete()
      .lt("created_at", new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString());
  } catch {
    /* table not created yet - fine */
  }

  return NextResponse.json({ ok: result.errors.length === 0, ...result });
}
