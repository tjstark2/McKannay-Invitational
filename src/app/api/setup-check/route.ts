import { NextResponse } from "next/server";
import { getAdminClient } from "@/lib/server/push";
import { billingEnv, formatPrice, getPrice, stripe } from "@/lib/server/stripe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// One page that says whether every outside-the-code job is done: SQL files,
// Vercel settings, the 10-minute cron, the AI key, Stripe. Locked with
// CRON_SECRET. Reports yes/no and labels only - never a key.

type Status = "ok" | "warn" | "fail" | "manual";
type Check = { group: string; name: string; status: Status; detail: string };

const SITE = "https://www.tourneybirdie.com";
const WEBHOOK_URL = `${SITE}/api/billing/webhook`;
const WEBHOOK_EVENTS = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "customer.subscription.deleted",
  "charge.refunded",
];

function ago(iso: string): string {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
}

export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization") ?? "";
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, error: secret ? "Wrong secret." : "CRON_SECRET isn't set in Vercel yet." }, { status: 401 });
  }

  const checks: Check[] = [];
  const add = (group: string, name: string, status: Status, detail: string) => checks.push({ group, name, status, detail });

  // ---- Vercel settings -------------------------------------------------
  const G1 = "1. Vercel settings";
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "";
  add(G1, "NEXT_PUBLIC_SITE_URL", site === SITE ? "ok" : "fail", site === SITE ? SITE : `Is "${site || "(missing)"}" - should be ${SITE}`);
  add(G1, "CRON_SECRET", "ok", "Set (you just used it)");
  const vapid = Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
  add(G1, "Push keys (VAPID)", vapid ? "ok" : "fail", vapid ? "Both set" : "NEXT_PUBLIC_VAPID_PUBLIC_KEY or VAPID_PRIVATE_KEY missing - no push notifications");
  const admin = getAdminClient();
  if (!admin) {
    add(G1, "SUPABASE_SERVICE_ROLE_KEY", "fail", "Missing - the server can't do anything");
    return NextResponse.json({ ok: true, checks });
  }
  const probe = await admin.from("trips").select("id", { head: true, count: "exact" });
  add(G1, "SUPABASE_SERVICE_ROLE_KEY", probe.error ? "fail" : "ok", probe.error ? `Rejected: ${probe.error.message}` : "Works");

  // ---- SQL files ------------------------------------------------------
  const G2 = "2. Database (SQL files run)";
  const { data: rows, error: rpcErr } = await admin.rpc("setup_checks");
  if (rpcErr) {
    add(G2, "setup_checks", "fail", "Couldn't run the check - run bundleI2.sql in Supabase SQL Editor first");
  } else {
    for (const r of (rows ?? []) as { check_name: string; ok: boolean; detail: string }[]) {
      add(G2, r.check_name, r.ok ? "ok" : "fail", r.ok ? "In place" : `Missing - run ${r.detail}`);
    }
  }

  // ---- Cron ------------------------------------------------------------
  const G3 = "3. Background check (cron-job.org)";
  const { data: hb } = await admin.from("system_status").select("updated_at,value").eq("key", "cron").maybeSingle();
  const last = (hb as { updated_at?: string } | null)?.updated_at;
  if (!last) add(G3, "Cron has run", "fail", "Never - set up the cron-job.org job (Setup sheet, step C)");
  else {
    const mins = (Date.now() - new Date(last).getTime()) / 60000;
    add(G3, "Cron has run", mins <= 15 ? "ok" : "fail", mins <= 15 ? `Last ran ${ago(last)}` : `Last ran ${ago(last)} - should be every 10 minutes. Check the job is enabled`);
    const errs = ((hb as { value?: { errors?: string[] } }).value?.errors ?? []).length;
    add(G3, "Last run had no errors", errs ? "warn" : "ok", errs ? `${errs} error(s) - see Table Editor > error_log` : "Clean");
  }

  // ---- AI ----------------------------------------------------------------
  const G4 = "4. AI (award lines, scorecard photos)";
  const aiKey = process.env.ANTHROPIC_API_KEY;
  const model = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";
  if (!aiKey) add(G4, "ANTHROPIC_API_KEY", "fail", "Missing - award lines stay as templates, scorecard photos won't read");
  else {
    try {
      const res = await fetch(`https://api.anthropic.com/v1/models/${encodeURIComponent(model)}`, {
        headers: { "x-api-key": aiKey, "anthropic-version": "2023-06-01" },
        cache: "no-store",
      });
      if (res.ok) add(G4, "ANTHROPIC_API_KEY + model", "ok", `Key works, model "${model}" available`);
      else if (res.status === 401) add(G4, "ANTHROPIC_API_KEY", "fail", "Key rejected - make a new one at console.anthropic.com");
      else if (res.status === 404) add(G4, "Model", "fail", `Model "${model}" not found - add ANTHROPIC_MODEL in Vercel with a current model name`);
      else add(G4, "ANTHROPIC_API_KEY", "warn", `Anthropic answered ${res.status}`);
    } catch {
      add(G4, "ANTHROPIC_API_KEY", "warn", "Couldn't reach Anthropic to check");
    }
  }

  // ---- Stripe ------------------------------------------------------------
  const G5 = "5. Payments (Stripe)";
  const env = billingEnv();
  const key = env.secretKey;
  add(G5, "BILLING_MODE", process.env.BILLING_MODE === "live" ? "ok" : "fail", process.env.BILLING_MODE === "live" ? "live (checkout is on)" : "Not 'live' - every upgrade is a free preview");
  if (!key) add(G5, "STRIPE_SECRET_KEY", "fail", "Missing");
  else {
    const mode = key.startsWith("sk_live_") ? "LIVE - real money" : key.startsWith("sk_test_") ? "TEST - fake cards only" : "unrecognised";
    add(G5, "STRIPE_SECRET_KEY", key.startsWith("sk_live_") || key.startsWith("sk_test_") ? (key.startsWith("sk_live_") ? "ok" : "warn") : "fail", `Mode: ${mode}${key.startsWith("sk_test_") ? " - switch to live keys before real people pay" : ""}`);
    add(G5, "STRIPE_WEBHOOK_SECRET", env.webhookSecret?.startsWith("whsec_") ? "ok" : "fail", env.webhookSecret ? (env.webhookSecret.startsWith("whsec_") ? "Set" : "Doesn't start whsec_") : "Missing");

    const priceCheck = async (label: string, id: string | null, want: "one_time" | "monthly") => {
      if (!id) return add(G5, label, label.includes("SETUP") ? "warn" : "fail", "Missing");
      try {
        const p = await getPrice(key, id);
        const monthly = p.recurring?.interval === "month";
        const right = want === "monthly" ? monthly : !p.recurring;
        add(G5, label, right ? "ok" : "fail", right ? formatPrice(p) : `${formatPrice(p)} - should be ${want === "monthly" ? "Recurring, monthly" : "One-off"}`);
      } catch (e) {
        add(G5, label, "fail", `Stripe can't find it (${e instanceof Error ? e.message : "error"}) - test and live price ids differ`);
      }
    };
    await priceCheck("STRIPE_PRICE_PRO", env.prices.pro, "one_time");
    await priceCheck("STRIPE_PRICE_BOSS", env.prices.boss, "monthly");
    await priceCheck("STRIPE_PRICE_BOSS_SETUP", env.bossSetup, "one_time");

    try {
      const wh = await stripe<{ data: { url: string; status: string; enabled_events: string[] }[] }>(key, "GET", "/webhook_endpoints?limit=100");
      const ep = wh.data.find((w) => w.url === WEBHOOK_URL);
      if (!ep) add(G5, "Webhook endpoint", "fail", `No endpoint for ${WEBHOOK_URL} in this mode`);
      else {
        const missing = ep.enabled_events.includes("*") ? [] : WEBHOOK_EVENTS.filter((e) => !ep.enabled_events.includes(e));
        add(G5, "Webhook endpoint", ep.status === "enabled" && missing.length === 0 ? "ok" : "fail",
          ep.status !== "enabled" ? "Exists but disabled" : missing.length ? `Missing events: ${missing.join(", ")}` : "Enabled, all 4 events");
      }
    } catch (e) {
      add(G5, "Webhook endpoint", "warn", `Couldn't check (${e instanceof Error ? e.message : "error"})`);
    }

    try {
      const pc = await stripe<{ data: { active: boolean; is_default: boolean; features: { subscription_cancel?: { enabled: boolean }; payment_method_update?: { enabled: boolean }; invoice_history?: { enabled: boolean } } }[] }>(
        key, "GET", "/billing_portal/configurations?limit=10"
      );
      const c = pc.data.find((x) => x.is_default && x.active) ?? pc.data.find((x) => x.active);
      if (!c) add(G5, "Customer portal", "fail", "Not activated - Settings > Billing > Customer portal > Activate");
      else {
        const off = [
          !c.features.subscription_cancel?.enabled && "cancel subscriptions",
          !c.features.payment_method_update?.enabled && "update payment methods",
          !c.features.invoice_history?.enabled && "invoice history",
        ].filter(Boolean);
        add(G5, "Customer portal", off.length ? "warn" : "ok", off.length ? `Active, but turn on: ${off.join(", ")}` : "Active - cancel, card update, receipts all on");
      }
    } catch (e) {
      add(G5, "Customer portal", "fail", `Not set up (${e instanceof Error ? e.message : "error"})`);
    }
  }

  // ---- Health ------------------------------------------------------------
  const G6 = "6. Health";
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { count, error: elErr } = await admin.from("error_log").select("id", { head: true, count: "exact" }).gte("created_at", since);
  if (elErr) add(G6, "Crash reports", "fail", "error_log table missing - run bundleI2.sql");
  else add(G6, "Crash reports (last 24 h)", (count ?? 0) === 0 ? "ok" : "warn", (count ?? 0) === 0 ? "None" : `${count} - open Table Editor > error_log`);

  // ---- By hand -------------------------------------------------------------
  const G7 = "7. Check by hand (the server can't see these)";
  add(G7, "Supabase redirect URL", "manual", "Authentication > URL Configuration lists https://www.tourneybirdie.com/**");
  add(G7, "Real email (Resend SMTP)", "manual", "A password reset arrives from TourneyBirdie, not Supabase, within a minute, not in spam");
  add(G7, "Branded email templates", "manual", "That reset email has the green TourneyBirdie header");
  add(G7, "Backups", "manual", "Supabase Pro plan + daily backups (optional, $25/mo)");

  return NextResponse.json({ ok: true, checks, checkedAt: new Date().toISOString() });
}
