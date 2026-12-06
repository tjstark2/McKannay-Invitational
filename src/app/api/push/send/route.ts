import { NextResponse } from "next/server";

export const runtime = "nodejs";

import type { Category } from "@/features/notifications/categories";
import { configureWebPush, getAdminClient, sendPushToUsers } from "@/lib/server/push";

/**
 * Sends a push to a set of users. Called from the app when something worth
 * interrupting someone for happens (eagle, ace, big swing in the match).
 * Preference checks, delivery and pruning live in lib/server/push.
 *
 * Needs, in Vercel env:
 *   NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT
 *   SUPABASE_SERVICE_ROLE_KEY (to read other people's subscriptions)
 */
export async function POST(req: Request) {
  const admin = getAdminClient();
  if (!admin || !configureWebPush()) {
    return NextResponse.json(
      { ok: false, error: "Push isn't configured yet." },
      { status: 500 }
    );
  }

  // Who is calling? Without this anyone on the internet could buzz any
  // phone that has notifications on, with any text and any link.
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  const { data: userData } = token ? await admin.auth.getUser(token) : { data: { user: null } };
  const caller = userData?.user ?? null;
  if (!caller) {
    return NextResponse.json({ ok: false, error: "Not signed in." }, { status: 401 });
  }

  let body: {
    userIds?: string[];
    title?: string;
    message?: string;
    category?: Category;
    kind?: string;
    url?: string;
    tripId?: string;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Bad request." }, { status: 400 });
  }

  const asked = (body.userIds ?? []).filter(Boolean);
  if (asked.length === 0 || !body.message) {
    return NextResponse.json({ ok: false, error: "Nothing to send." }, { status: 400 });
  }

  // You can only reach people in a tournament you're in (and, when the
  // tournament is named, only that one).
  const [{ data: mine }, { data: owned }] = await Promise.all([
    admin.from("trip_members").select("trip_id").eq("user_id", caller.id).eq("status", "active"),
    admin.from("trips").select("id").eq("owner_id", caller.id),
  ]);
  const myTrips = new Set([
    ...((mine ?? []) as { trip_id: string }[]).map((r) => r.trip_id),
    ...((owned ?? []) as { id: string }[]).map((r) => r.id),
  ]);
  if (body.tripId && !myTrips.has(body.tripId)) {
    return NextResponse.json({ ok: false, error: "Not in that tournament." }, { status: 403 });
  }
  const scope = body.tripId ? [body.tripId] : [...myTrips];
  if (scope.length === 0) return NextResponse.json({ ok: true, sent: 0 });
  const [{ data: peers }, { data: owners }] = await Promise.all([
    admin.from("trip_members").select("user_id").in("trip_id", scope).eq("status", "active"),
    admin.from("trips").select("owner_id").in("id", scope),
  ]);
  const reachable = new Set([
    ...((peers ?? []) as { user_id: string }[]).map((r) => r.user_id),
    ...((owners ?? []) as { owner_id: string | null }[]).map((r) => r.owner_id).filter((x): x is string => Boolean(x)),
  ]);
  const userIds = asked.filter((id) => reachable.has(id));
  if (userIds.length === 0) return NextResponse.json({ ok: true, sent: 0 });

  const sent = await sendPushToUsers(admin, {
    userIds,
    title: body.title || "TourneyBirdie",
    message: body.message,
    category: body.category ?? "live_action",
    kind: body.kind,
    url: body.url,
    tripId: body.tripId ?? null,
  });
  return NextResponse.json({ ok: true, sent });
}
