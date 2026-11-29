import { NextResponse } from "next/server";
import { getAdminClient } from "@/lib/server/push";
import { billingEnv, verifyStripeSignature, type StripeSession } from "@/lib/server/stripe";
import { completeSession, endSubscription, refundPayment } from "@/lib/server/billing";
import { logServerError } from "@/lib/server/errorLog";

export const runtime = "nodejs";

/**
 * Stripe tells us about payments here. Point the Stripe webhook at
 * https://www.tourneybirdie.com/api/billing/webhook with these events:
 *   checkout.session.completed
 *   checkout.session.async_payment_succeeded
 *   customer.subscription.deleted
 *   charge.refunded
 */
export async function POST(req: Request) {
  const env = billingEnv();
  const admin = getAdminClient();
  if (!env.webhookSecret || !admin) return NextResponse.json({ ok: false }, { status: 503 });

  const raw = await req.text();
  if (!verifyStripeSignature(raw, req.headers.get("stripe-signature"), env.webhookSecret)) {
    return NextResponse.json({ ok: false, error: "Bad signature." }, { status: 400 });
  }

  const event = JSON.parse(raw) as { type: string; data: { object: Record<string, unknown> } };
  try {
    if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
      await completeSession(admin, event.data.object as unknown as StripeSession);
    } else if (event.type === "customer.subscription.deleted") {
      const id = event.data.object.id;
      if (typeof id === "string") await endSubscription(admin, id);
    } else if (event.type === "charge.refunded") {
      // Only a full refund takes an upgrade back; a partial one is a goodwill
      // gesture and leaves it on.
      const c = event.data.object as { refunded?: boolean; payment_intent?: unknown };
      if (c.refunded && typeof c.payment_intent === "string") await refundPayment(admin, c.payment_intent);
    }
  } catch (e) {
    await logServerError(admin, "stripe-webhook", e, { type: event.type });
    // Tell Stripe to retry - it does, for days.
    return NextResponse.json({ ok: false }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
