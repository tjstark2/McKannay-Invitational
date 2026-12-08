import { NextResponse } from "next/server";
import { getAdminClient, organizerIds } from "@/lib/server/push";
import { grant, isActivationCode, isComped } from "@/lib/server/billing";

export const runtime = "nodejs";

/**
 * Redeem an activation code. A good code comps the account for good: Birdie
 * Boss now, and Pro free on every tournament they run - even after billing
 * goes live. Given a tournament they organize, that one goes Pro straight away.
 */
export async function POST(req: Request) {
  const admin = getAdminClient();
  if (!admin) return NextResponse.json({ ok: false, error: "Server isn't configured." }, { status: 500 });

  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  const { data: userData } = token ? await admin.auth.getUser(token) : { data: { user: null } };
  const user = userData?.user ?? null;
  if (!user) return NextResponse.json({ ok: false, error: "Sign in first." }, { status: 401 });

  let body: { code?: string; tripId?: string } = {};
  try {
    body = await req.json();
  } catch {
    /* fall through */
  }
  const code = String(body.code ?? "").slice(0, 64);
  if (!code.trim() || !isActivationCode(code)) {
    // A short pause makes guessing codes slow.
    await new Promise((r) => setTimeout(r, 800));
    return NextResponse.json({ ok: false, error: "That code isn't right. Check it and try again." }, { status: 400 });
  }

  if (!(await isComped(admin, user.id))) {
    const ok = await grant(admin, { product: "boss", userId: user.id, tripId: null, source: "comp" });
    if (!ok) return NextResponse.json({ ok: false, error: "Couldn't activate - try again." }, { status: 500 });
  }

  const tripId = body.tripId ? String(body.tripId) : null;
  if (tripId && (await organizerIds(admin, tripId)).includes(user.id)) {
    await grant(admin, { product: "pro", userId: user.id, tripId, source: "comp" });
  }
  return NextResponse.json({ ok: true });
}
