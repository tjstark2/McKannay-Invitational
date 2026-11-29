import { NextResponse } from "next/server";
import { billingEnv, formatPrice, getPrice } from "@/lib/server/stripe";

export const runtime = "nodejs";

// Price labels change rarely; don't ask Stripe on every screen.
let cache: { at: number; body: unknown } | null = null;
const TTL_MS = 5 * 60 * 1000;

/** Whether billing is live, and what each product costs, for the buttons. */
export async function GET() {
  if (cache && Date.now() - cache.at < TTL_MS) return NextResponse.json(cache.body);
  const env = billingEnv();
  let body: { live: boolean; prices: { pro: string | null; boss: string | null } } = {
    live: false,
    prices: { pro: null, boss: null },
  };
  if (env.live) {
    try {
      const [pro, boss, setup] = await Promise.all([
        getPrice(env.secretKey!, env.prices.pro!),
        getPrice(env.secretKey!, env.prices.boss!),
        env.bossSetup ? getPrice(env.secretKey!, env.bossSetup) : Promise.resolve(null),
      ]);
      // "$3.99, then $0.99/mo" when there is a joining fee.
      // The joining fee is added to the first month, so day one costs both:
      // a $3.00 fee + $0.99/mo reads "$3.99 today, then $0.99/mo".
      const today =
        setup && boss.recurring && setup.unit_amount != null && boss.unit_amount != null
          ? formatPrice({ unit_amount: setup.unit_amount + boss.unit_amount, currency: boss.currency, recurring: null })
          : null;
      const bossLabel = today ? `${today} today, then ${formatPrice(boss)}` : formatPrice(boss);
      body = { live: true, prices: { pro: formatPrice(pro), boss: bossLabel } };
    } catch {
      body = { live: true, prices: { pro: null, boss: null } };
    }
  }
  cache = { at: Date.now(), body };
  return NextResponse.json(body);
}
