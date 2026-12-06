// Server-only push plumbing shared by /api/push/send, /api/cron/reminders and
// /api/notify-event, so preference checks, delivery and dead-subscription
// pruning can never drift apart between routes.

import webpush from "web-push";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  inQuietHours,
  isCritical,
  nextQuietEnd,
  wantsCategory,
  type Category,
  type Prefs,
} from "@/features/notifications/categories";

export type PushArgs = {
  userIds: string[];
  title: string;
  message: string;
  category: Category;
  kind?: string;
  url?: string;
  /** Which tournament it came from - for the record and the notification centre. */
  tripId?: string | null;
};

/** Live action: at most one push per person in this window. */
const LIVE_GAP_MS = 10 * 60 * 1000;

/** Service-role client, or null when the env isn't configured. */
export function getAdminClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, { auth: { persistSession: false } });
}

/** True once VAPID is configured; safe to call more than once. */
export function configureWebPush(): boolean {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return false;
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || "mailto:hello@tourneybirdie.com",
    publicKey,
    privateKey
  );
  return true;
}

/**
 * Send one notification to a set of users. Loads each person's preferences,
 * runs the shared shouldDeliver decision, pushes to every registered device
 * and prunes subscriptions the push service says are gone (404/410).
 */
export async function sendPushToUsers(
  admin: SupabaseClient,
  args: PushArgs
): Promise<number> {
  const userIds = args.userIds.filter(Boolean);
  if (userIds.length === 0) return 0;

  const { data: prefs } = await admin
    .from("notification_prefs")
    .select(
      "user_id,round_day,live_action,my_card,awards,clubhouse_level,organizer,quiet_start,quiet_end,time_zone"
    )
    .in("user_id", userIds);
  const prefById = new Map(
    ((prefs ?? []) as Record<string, unknown>[]).map((p) => [
      p.user_id as string,
      p as unknown as Partial<Prefs>,
    ])
  );
  // Anyone who never saved a time zone gets the tournament's, then Eastern -
  // never the server's UTC, which put quiet hours across a US afternoon.
  let fallbackTz = "America/New_York";
  if (args.tripId) {
    const { data: t } = await admin.from("trips").select("time_zone").eq("id", args.tripId).maybeSingle();
    const tz = (t as { time_zone?: string | null } | null)?.time_zone;
    if (tz) fallbackTz = tz;
  }
  for (const id of userIds) {
    const p = prefById.get(id);
    if (!p) prefById.set(id, { time_zone: fallbackTz });
    else if (!p.time_zone) prefById.set(id, { ...p, time_zone: fallbackTz });
  }

  const notification = {
    category: args.category,
    kind: args.kind,
    title: args.title,
    message: args.message,
  };
  // Two questions, answered separately. Does this person want it at all? And
  // if so, is it a civil hour? Wanted-but-asleep WAITS for morning. It used to
  // be thrown away, which silently lost notifications all through 2026.
  const wanted: string[] = [];
  const held: { userId: string; until: string }[] = [];
  for (const id of userIds) {
    const prefs = prefById.get(id) ?? null;
    if (!wantsCategory(notification, prefs)) continue;
    if (args.category === "essential" || isCritical(args.kind) || !inQuietHours(prefs)) {
      wanted.push(id);
    } else {
      held.push({ userId: id, until: nextQuietEnd(prefs) });
    }
  }

  // Live action is rate limited: one buzz per person every 10 minutes. What
  // lands in between is kept (it shows in the app) and the next push says how
  // many more there were. A four-match round used to buzz every phone 15-30
  // times.
  let quiet: string[] = [];
  const extraFor = new Map<string, number>();
  if (args.category === "live_action" && !isCritical(args.kind) && wanted.length > 0) {
    const now = Date.now();
    const { data: recent } = await admin
      .from("notifications")
      .select("user_id")
      .eq("category", "live_action")
      .not("delivered_at", "is", null)
      .gte("delivered_at", new Date(now - LIVE_GAP_MS).toISOString())
      .in("user_id", wanted);
    const busy = new Set(((recent ?? []) as { user_id: string }[]).map((r) => r.user_id));
    quiet = wanted.filter((id) => busy.has(id));
    const go = wanted.filter((id) => !busy.has(id));
    wanted.length = 0;
    wanted.push(...go);
    if (go.length > 0) {
      const { data: missed } = await admin
        .from("notifications")
        .select("id,user_id")
        .eq("category", "live_action")
        .is("delivered_at", null)
        .is("hold_until", null)
        .gte("created_at", new Date(now - 6 * 3600000).toISOString())
        .in("user_id", go);
      const rows = (missed ?? []) as { id: string; user_id: string }[];
      for (const r of rows) extraFor.set(r.user_id, (extraFor.get(r.user_id) ?? 0) + 1);
      // Rolled into this push - mark them sent so they aren't counted again.
      if (rows.length > 0) {
        await admin.from("notifications").update({ delivered_at: new Date(now).toISOString() }).in("id", rows.map((r) => r.id));
      }
    }
  }

  await recordNotifications(admin, args, wanted, held, quiet);
  if (wanted.length === 0) return 0;

  const { data: subs } = await admin
    .from("push_subscriptions")
    .select("id,user_id,endpoint,p256dh,auth")
    .in("user_id", wanted);

  const payloadFor = (userId: string) => {
    const more = extraFor.get(userId) ?? 0;
    return JSON.stringify({
      title: args.title,
      body: more > 0 ? `${args.message} (+${more} more in the app)` : args.message,
      url: args.url || "/home",
    });
  };

  let sent = 0;
  const dead: string[] = [];
  await Promise.all(
    ((subs ?? []) as Record<string, unknown>[]).map(async (s) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: s.endpoint as string,
            keys: { p256dh: s.p256dh as string, auth: s.auth as string },
          },
          payloadFor(s.user_id as string)
        );
        sent += 1;
      } catch (err) {
        const code = (err as { statusCode?: number })?.statusCode;
        if (code === 404 || code === 410) dead.push(s.id as string);
      }
    })
  );
  if (dead.length > 0) {
    await admin.from("push_subscriptions").delete().in("id", dead);
  }
  return sent;
}

/**
 * One row per recipient: delivered now, held with a time to send, or quiet
 * (rate limited - shown in the app, counted into the next push).
 */
async function recordNotifications(
  admin: SupabaseClient,
  args: PushArgs,
  delivered: string[],
  held: { userId: string; until: string }[],
  quiet: string[] = []
): Promise<void> {
  const base = {
    trip_id: args.tripId ?? null,
    category: args.category,
    kind: args.kind ?? null,
    title: args.title,
    body: args.message,
    url: args.url ?? null,
  };
  const rows = [
    ...delivered.map((user_id) => ({ ...base, user_id, delivered_at: new Date().toISOString() })),
    ...held.map((h) => ({ ...base, user_id: h.userId, hold_until: h.until })),
    ...quiet.map((user_id) => ({ ...base, user_id })),
  ];
  if (rows.length === 0) return;
  try {
    await admin.from("notifications").insert(rows);
  } catch {
    // Bookkeeping must never stop a notification going out.
  }
}

/**
 * Send everything held overnight whose time has come. Called by the cron.
 * Identical messages are grouped so one push covers everyone waiting on it.
 */
export async function flushHeldNotifications(admin: SupabaseClient): Promise<number> {
  const { data } = await admin
    .from("notifications")
    .select("id,user_id,title,body,url")
    .is("delivered_at", null)
    .not("hold_until", "is", null)
    .lte("hold_until", new Date().toISOString())
    .limit(300);
  const rows = (data ?? []) as { id: string; user_id: string; title: string; body: string; url: string | null }[];
  if (rows.length === 0) return 0;

  const groups = new Map<string, { title: string; body: string; url: string | null; ids: string[]; users: string[] }>();
  for (const r of rows) {
    const key = `${r.title}\u0000${r.body}\u0000${r.url ?? ""}`;
    const g = groups.get(key) ?? { title: r.title, body: r.body, url: r.url, ids: [], users: [] };
    g.ids.push(r.id);
    g.users.push(r.user_id);
    groups.set(key, g);
  }

  let sent = 0;
  for (const g of groups.values()) {
    const { data: subs } = await admin
      .from("push_subscriptions")
      .select("endpoint,p256dh,auth")
      .in("user_id", g.users);
    const payload = JSON.stringify({ title: g.title, body: g.body, url: g.url || "/home" });
    await Promise.all(
      ((subs ?? []) as Record<string, unknown>[]).map(async (s) => {
        try {
          await webpush.sendNotification(
            { endpoint: s.endpoint as string, keys: { p256dh: s.p256dh as string, auth: s.auth as string } },
            payload
          );
          sent += 1;
        } catch {
          /* a dead subscription is pruned on the next normal send */
        }
      })
    );
    await admin
      .from("notifications")
      .update({ delivered_at: new Date().toISOString(), hold_until: null })
      .in("id", g.ids);
  }
  return sent;
}

/**
 * One-shot guard for round-scoped events: returns true the first time it is
 * called for a (round, kind) pair, false ever after. Backed by reminder_log's
 * unique constraint, so two racing callers can't both get true.
 */
export async function onceForRound(
  admin: SupabaseClient,
  roundId: string,
  kind: string
): Promise<boolean> {
  const { error } = await admin.from("reminder_log").insert({ round_id: roundId, kind });
  // A unique violation means someone else already sent this one.
  return !error;
}

/** Owner + active admins of a trip, deduplicated. */
export async function organizerIds(admin: SupabaseClient, tripId: string): Promise<string[]> {
  const [{ data: trip }, { data: mgrs }] = await Promise.all([
    admin.from("trips").select("owner_id").eq("id", tripId).maybeSingle(),
    admin
      .from("trip_members")
      .select("user_id,role")
      .eq("trip_id", tripId)
      .eq("status", "active")
      .in("role", ["owner", "admin"]),
  ]);
  const ids = new Set<string>();
  const ownerId = (trip as { owner_id?: string } | null)?.owner_id;
  if (ownerId) ids.add(ownerId);
  for (const m of (mgrs ?? []) as { user_id: string }[]) ids.add(m.user_id);
  return [...ids];
}

/** Active members' user ids for a trip. */
export async function activeMemberIds(admin: SupabaseClient, tripId: string): Promise<string[]> {
  const { data } = await admin
    .from("trip_members")
    .select("user_id")
    .eq("trip_id", tripId)
    .eq("status", "active");
  return ((data ?? []) as { user_id: string }[]).map((m) => m.user_id);
}

type RoundRow = {
  id: string;
  trip_id: string;
  title: string;
  round_number: number | null;
  started_at: string | null;
  finished_at: string | null;
  first_score_at: string | null;
};

const SEVEN_HOURS_MS = 7 * 60 * 60 * 1000;

/** Mirrors features/voting/votingStatus.ts, over raw rows. */
function concluded(round: RoundRow, all: RoundRow[], now: number): boolean {
  if (round.finished_at) return true;
  const later = all.some(
    (r) => (r.round_number ?? 0) > (round.round_number ?? 0) && r.started_at
  );
  if (later) return true;
  if (round.first_score_at) {
    const first = new Date(round.first_score_at).getTime();
    if (Number.isFinite(first) && now - first >= SEVEN_HOURS_MS) return true;
  }
  return false;
}

/**
 * Finds every round whose voting has concluded, has real votes or awards from
 * the scores (Pro only), and hasn't had its "awards are in" push yet, then
 * sends it to the trip's active members.
 * Safe to run any number of times (reminder_log dedupes); pass a tripId to
 * limit the sweep, or nothing to sweep everything (the cron does the latter).
 */
export async function sweepConcludedVoting(
  admin: SupabaseClient,
  tripId?: string
): Promise<number> {
  let q = admin
    .from("rounds")
    .select("id,trip_id,title,round_number,started_at,finished_at,first_score_at")
    .not("started_at", "is", null);
  if (tripId) q = q.eq("trip_id", tripId);
  const { data: roundRows } = await q;
  const rounds = (roundRows ?? []) as RoundRow[];
  if (rounds.length === 0) return 0;

  const byTrip = new Map<string, RoundRow[]>();
  for (const r of rounds) byTrip.set(r.trip_id, [...(byTrip.get(r.trip_id) ?? []), r]);

  const now = Date.now();
  const due: RoundRow[] = [];
  for (const list of byTrip.values()) {
    for (const r of list) if (concluded(r, list, now)) due.push(r);
  }
  if (due.length === 0) return 0;

  // Only rounds that actually collected votes have anything to reveal.
  const { data: voteRows } = await admin
    .from("round_votes")
    .select("round_id")
    .in(
      "round_id",
      due.map((r) => r.id)
    );
  const voted = new Set(((voteRows ?? []) as { round_id: string }[]).map((v) => v.round_id));

  // Rounds the scores gave awards to, closed in the last day. The window
  // stops a rebuild of an old round from announcing itself months later.
  const recent = due.filter((r) => r.finished_at && now - new Date(r.finished_at).getTime() < 24 * 3600000);
  const { data: awardRows } = recent.length
    ? await admin.from("round_awards").select("round_id").in("round_id", recent.map((r) => r.id))
    : { data: [] };
  const awarded = new Set(((awardRows ?? []) as { round_id: string }[]).map((a) => a.round_id));

  let sent = 0;
  for (const r of due) {
    if (!voted.has(r.id) && !awarded.has(r.id)) continue;
    const { data: trip } = await admin
      .from("trips")
      .select("name,join_code,is_pro")
      .eq("id", r.trip_id)
      .maybeSingle();
    const t = (trip ?? {}) as { name?: string; join_code?: string; is_pro?: boolean | null };
    // Awards are a Pro feature - free tournaments get no reveal to announce.
    if (!t.is_pro) continue;
    if (!(await onceForRound(admin, r.id, "results_revealed"))) continue;
    const members = await activeMemberIds(admin, r.trip_id);
    sent += await sendPushToUsers(admin, {
      userIds: members,
      title: t.name ?? "TourneyBirdie",
      message: `The awards are in for ${r.title}. Open the app and find out who's getting roasted.`,
      category: "awards",
      url: t.join_code ? `/t/${t.join_code}` : "/home",
    });
  }
  return sent;
}
