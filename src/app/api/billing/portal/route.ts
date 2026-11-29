import { NextResponse } from "next/server";
import { getAdminClient } from "@/lib/server/push";
import { billingEnv, createPortal } from "@/lib/server/stripe";
import { customerFor, safeReturnPath } from "@/lib/server/billing";

export const runtime = "nodejs";

/**
 * "Manage billing" - Stripe's own page for changing the card, downloading
 * receipts and cancelling Birdie Boss. Turn the portal on once in Stripe:
 * Settings > Billing > Customer portal.
 */
export async function POST(req: Request) {
  const admin = getAdminClient();
  const env = billingEnv();
  if (!admin) return NextResponse.json({ ok: false, error: "Server isn't configured." }, { status: 500 });
  if (!env.live) return NextResponse.json({ ok: false, error: "Billing isn't switched on yet." }, { status: 400 });

  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  const { data: userData } = token ? await admin.auth.getUser(token) : { data: { user: null } };
  const user = userData?.user ?? null;
  if (!user) return NextResponse.json({ ok: false, error: "Sign in first." }, { status: 401 });

  let body: { returnPath?: string } = {};
  try {
    body = await req.json();
  } catch {
    /* fall through */
  }
  const customerId = await customerFor(admin, user.id);
  if (!customerId) {
    return NextResponse.json({ ok: false, error: "Nothing to manage yet - no card on file." }, { status: 404 });
  }
  const site = process.env.NEXT_PUBLIC_SITE_URL || new URL(req.url).origin;
  try {
    const url = await createPortal(env.secretKey!, customerId, `${site}${safeReturnPath(body.returnPath ?? "/profile")}`);
    return NextResponse.json({ ok: true, url });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: `Billing page isn't available right now (${e instanceof Error ? e.message : "unknown"}).` },
      { status: 502 }
    );
  }
}
