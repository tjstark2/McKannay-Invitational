import { NextResponse } from "next/server";
import { getAdminClient, organizerIds } from "@/lib/server/push";

export const runtime = "nodejs";

/**
 * Test mode: add a player by name, with no account. Only for the app's own
 * testers (TEST_MODE_EMAILS in Vercel, defaulting to TJ's two accounts) and
 * only on a tournament they organize. Real tournaments stay sign-up only.
 * A tournament that gets a test player is marked is_test, so it never counts
 * toward anyone's profile or stats.
 */
const DEFAULT_TESTERS = ["tjstark2@gmail.com", "tj.stark@kellogg.northwestern.edu"];

function testers(): string[] {
  const raw = process.env.TEST_MODE_EMAILS;
  const list = raw ? raw.split(",") : DEFAULT_TESTERS;
  return list.map((e) => e.trim().toLowerCase()).filter(Boolean);
}

async function caller(req: Request) {
  const admin = getAdminClient();
  if (!admin) return { admin: null, user: null };
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  const { data } = token ? await admin.auth.getUser(token) : { data: { user: null } };
  return { admin, user: data?.user ?? null };
}

/** GET ?tripId= -> { allowed } : whether to show the test-player box at all. */
export async function GET(req: Request) {
  const { admin, user } = await caller(req);
  if (!admin || !user?.email) return NextResponse.json({ allowed: false });
  if (!testers().includes(user.email.toLowerCase())) return NextResponse.json({ allowed: false });
  const tripId = new URL(req.url).searchParams.get("tripId") ?? "";
  if (!tripId || !(await organizerIds(admin, tripId)).includes(user.id)) return NextResponse.json({ allowed: false });
  return NextResponse.json({ allowed: true });
}

/** POST { tripId, name, handicap, team: "A" | "B" } */
export async function POST(req: Request) {
  const { admin, user } = await caller(req);
  if (!admin) return NextResponse.json({ ok: false, error: "Server isn't configured." }, { status: 500 });
  if (!user?.email) return NextResponse.json({ ok: false, error: "Not signed in." }, { status: 401 });
  if (!testers().includes(user.email.toLowerCase())) {
    return NextResponse.json({ ok: false, error: "Test mode isn't on for this account." }, { status: 403 });
  }

  let body: { tripId?: string; name?: string; handicap?: number | null; team?: string } = {};
  try {
    body = await req.json();
  } catch {
    /* fall through */
  }
  const tripId = String(body.tripId ?? "");
  const name = String(body.name ?? "").trim().slice(0, 40);
  // null / missing = no handicap yet (the organizer sets it later), same as a
  // member who hasn't entered one.
  const hcp = body.handicap == null ? null : Number(body.handicap);
  const team = body.team === "A" || body.team === "B" ? body.team : null;
  if (!tripId || !name) return NextResponse.json({ ok: false, error: "Give the player a name." }, { status: 400 });
  if (hcp != null && (!Number.isFinite(hcp) || hcp < -10 || hcp > 54)) {
    return NextResponse.json({ ok: false, error: "Handicap should be between +10 and 54." }, { status: 400 });
  }
  if (!(await organizerIds(admin, tripId)).includes(user.id)) {
    return NextResponse.json({ ok: false, error: "Only an organizer of this tournament can add test players." }, { status: 403 });
  }

  let teamId: string | null = null;
  if (team) {
    const { data: t } = await admin.from("teams").select("id").eq("trip_id", tripId).eq("code", team).maybeSingle();
    teamId = (t as { id?: string } | null)?.id ?? null;
  }

  const { error } = await admin
    .from("players")
    .insert({ trip_id: tripId, display_name: name, handicap_index: hcp, account_id: null, team_id: teamId });
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });

  // Keep test tournaments out of everyone's stats. Needs bundleP.sql; harmless
  // if the column isn't there yet.
  await admin.from("trips").update({ is_test: true }).eq("id", tripId);

  return NextResponse.json({ ok: true });
}
