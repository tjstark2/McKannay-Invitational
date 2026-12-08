// Granting what was paid for. Server only - the database refuses these flags
// from the app itself (see bundleF_billing.sql), so this is the one way in.
//
// Every grant is recorded in `purchases`. A Stripe checkout can complete
// twice in our eyes (the return page AND the webhook both see it), so the
// session id is unique and the second one changes nothing.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Product, StripeSession } from "@/lib/server/stripe";

export type Grant = {
  product: Product;
  userId: string;
  tripId: string | null;
  source: "stripe" | "preview" | "comp";
  sessionId?: string | null;
  subscriptionId?: string | null;
  amountCents?: number | null;
  currency?: string | null;
  customerId?: string | null;
  paymentIntentId?: string | null;
};

export async function grant(admin: SupabaseClient, g: Grant): Promise<boolean> {
  if (g.product === "pro" && !g.tripId) return false;
  if (g.customerId) await saveCustomer(admin, g.userId, g.customerId);
  await admin.from("purchases").upsert(
    {
      user_id: g.userId,
      trip_id: g.tripId,
      product: g.product,
      source: g.source,
      stripe_session_id: g.sessionId ?? null,
      stripe_subscription_id: g.subscriptionId ?? null,
      amount_cents: g.amountCents ?? null,
      currency: g.currency ?? null,
      stripe_customer_id: g.customerId ?? null,
      stripe_payment_intent: g.paymentIntentId ?? null,
      status: "active",
    },
    g.sessionId ? { onConflict: "stripe_session_id", ignoreDuplicates: true } : undefined
  );

  const now = new Date().toISOString();
  if (g.product === "pro") {
    const { data, error } = await admin
      .from("trips")
      .update({ is_pro: true, pro_since: now })
      .eq("id", g.tripId!)
      .eq("is_pro", false)
      .select("id");
    if (!error && data?.length) await switchOnLiveScoring(admin, g.tripId!);
    // Already Pro counts as granted.
    return !error && (Boolean(data?.length) || (await isPro(admin, g.tripId!)));
  }
  const { error } = await admin
    .from("profiles")
    .update({ is_birdie_boss: true, birdie_boss_since: now })
    .eq("id", g.userId);
  return !error;
}

/**
 * Hole-by-hole live scoring is the main thing Pro buys, so turn it on - but
 * only before the first round starts. Switching scoring mode mid-trip would
 * strand the scores already entered.
 */
async function switchOnLiveScoring(admin: SupabaseClient, tripId: string): Promise<void> {
  const { count } = await admin
    .from("rounds")
    .select("id", { count: "exact", head: true })
    .eq("trip_id", tripId)
    .not("started_at", "is", null);
  if ((count ?? 0) > 0) return;
  await admin.from("trips").update({ scoring_mode: "hole_by_hole" }).eq("id", tripId);
}

export async function isPro(admin: SupabaseClient, tripId: string): Promise<boolean> {
  const { data } = await admin.from("trips").select("is_pro").eq("id", tripId).maybeSingle();
  return Boolean((data as { is_pro?: boolean } | null)?.is_pro);
}

/**
 * Activation codes - for letting friends in free. Kept on the server so they
 * never ship in the app. Set ACTIVATION_CODES in Vercel (comma separated) to
 * change them; without it the one code is "boo420". Case doesn't matter.
 */
export function isActivationCode(code: string): boolean {
  const codes = (process.env.ACTIVATION_CODES || "boo420")
    .split(",")
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean);
  return codes.includes(code.trim().toLowerCase());
}

/** Someone who redeemed an activation code: Pro on every tournament they run, free. */
export async function isComped(admin: SupabaseClient, userId: string): Promise<boolean> {
  const { count } = await admin
    .from("purchases")
    .select("user_id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("source", "comp")
    .eq("status", "active");
  return (count ?? 0) > 0;
}

export async function isBoss(admin: SupabaseClient, userId: string): Promise<boolean> {
  const { data } = await admin.from("profiles").select("is_birdie_boss").eq("id", userId).maybeSingle();
  return Boolean((data as { is_birdie_boss?: boolean } | null)?.is_birdie_boss);
}

/** A finished checkout - grant it if it was actually paid (or comped by a 100% code). */
export async function completeSession(admin: SupabaseClient, s: StripeSession): Promise<Product | null> {
  const paid = s.status === "complete" && (s.payment_status === "paid" || s.payment_status === "no_payment_required");
  const product = s.metadata?.product as Product | undefined;
  const userId = s.metadata?.user_id;
  if (!paid || !userId || (product !== "pro" && product !== "boss")) return null;
  const ok = await grant(admin, {
    product,
    userId,
    tripId: s.metadata?.trip_id || null,
    source: "stripe",
    sessionId: s.id,
    subscriptionId: s.subscription,
    amountCents: s.amount_total,
    currency: s.currency,
    customerId: s.customer,
    paymentIntentId: s.payment_intent,
  });
  return ok ? product : null;
}

/**
 * Remember someone's Stripe customer, so later checkouts reuse it and
 * "Manage billing" can open their page. Server-only table: nobody can point
 * their account at someone else's customer from the browser.
 */
export async function saveCustomer(admin: SupabaseClient, userId: string, customerId: string): Promise<void> {
  await admin
    .from("billing_customers")
    .upsert({ user_id: userId, stripe_customer_id: customerId }, { onConflict: "user_id" });
}

export async function customerFor(admin: SupabaseClient, userId: string): Promise<string | null> {
  const { data } = await admin
    .from("billing_customers")
    .select("stripe_customer_id")
    .eq("user_id", userId)
    .maybeSingle();
  return (data as { stripe_customer_id?: string } | null)?.stripe_customer_id ?? null;
}

/**
 * A one-off payment was refunded in full: mark it and take the upgrade back.
 * Pro goes off that tournament (unless another active purchase covers it).
 * A Boss subscription is not touched here - cancel it in Stripe and the
 * subscription-ended event removes Boss when the paid month runs out.
 */
export async function refundPayment(admin: SupabaseClient, paymentIntentId: string): Promise<void> {
  const { data } = await admin
    .from("purchases")
    .update({ status: "refunded" })
    .eq("stripe_payment_intent", paymentIntentId)
    .eq("status", "active")
    .select("product,trip_id,user_id");
  for (const row of (data ?? []) as { product: string; trip_id: string | null; user_id: string | null }[]) {
    if (row.product === "pro" && row.trip_id) {
      const { count } = await admin
        .from("purchases")
        .select("id", { count: "exact", head: true })
        .eq("trip_id", row.trip_id)
        .eq("product", "pro")
        .eq("status", "active");
      if ((count ?? 0) === 0) {
        await admin.from("trips").update({ is_pro: false }).eq("id", row.trip_id);
      }
    }
  }
}

/**
 * A Birdie Boss subscription ended. Take Boss away - unless they also have it
 * some other way (an older one-off purchase, a comp).
 */
export async function endSubscription(admin: SupabaseClient, subscriptionId: string): Promise<void> {
  const { data } = await admin
    .from("purchases")
    .update({ status: "ended" })
    .eq("stripe_subscription_id", subscriptionId)
    .select("user_id,product");
  for (const row of (data ?? []) as { user_id: string | null; product: string }[]) {
    if (row.product !== "boss" || !row.user_id) continue;
    const { count } = await admin
      .from("purchases")
      .select("id", { count: "exact", head: true })
      .eq("user_id", row.user_id)
      .eq("product", "boss")
      .eq("status", "active");
    if ((count ?? 0) === 0) {
      await admin.from("profiles").update({ is_birdie_boss: false }).eq("id", row.user_id);
    }
  }
}

/** Only ever send people back inside the app. */
export function safeReturnPath(raw: unknown): string {
  const p = typeof raw === "string" ? raw : "";
  return p.startsWith("/") && !p.startsWith("//") && !p.includes("\\") ? p : "/home";
}

export function withParam(path: string, key: string, value: string): string {
  return `${path}${path.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(value)}`;
}
