"use client";

// What you've bought (or been given), newest first, and the way into Stripe's
// own page to change a card, grab a receipt or cancel Birdie Boss.

import { useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useAuth } from "@/features/auth/AuthContext";
import { openBillingPortal, useBillingConfig } from "@/lib/billing";

type Purchase = {
  id: string;
  product: "pro" | "boss";
  source: "stripe" | "preview" | "comp";
  status: "active" | "ended" | "refunded";
  amountCents: number | null;
  currency: string | null;
  createdAt: string;
  tripName: string | null;
  subscription: boolean;
};

function money(cents: number | null, currency: string | null): string {
  if (cents == null) return "";
  const amount = cents / 100;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: (currency ?? "usd").toUpperCase(),
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
  }).format(amount);
}

export function PurchaseHistory() {
  const { user } = useAuth();
  const billing = useBillingConfig();
  const [rows, setRows] = useState<Purchase[] | null>(null);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase || !user?.id) return;
    let alive = true;
    void (async () => {
      const { data } = await supabase
        .from("purchases")
        .select("id,product,source,status,amount_cents,currency,created_at,stripe_subscription_id,trips(name)")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(50);
      if (!alive) return;
      setRows(
        ((data ?? []) as Record<string, unknown>[]).map((r) => {
          const trip = r.trips as { name?: string } | { name?: string }[] | null;
          const tripName = Array.isArray(trip) ? trip[0]?.name ?? null : trip?.name ?? null;
          return {
            id: r.id as string,
            product: r.product as Purchase["product"],
            source: r.source as Purchase["source"],
            status: r.status as Purchase["status"],
            amountCents: (r.amount_cents as number | null) ?? null,
            currency: (r.currency as string | null) ?? null,
            createdAt: r.created_at as string,
            tripName,
            subscription: Boolean(r.stripe_subscription_id),
          };
        })
      );
    })();
    return () => {
      alive = false;
    };
  }, [user?.id]);

  if (!rows || rows.length === 0) return null;
  const paidByCard = rows.some((r) => r.source === "stripe");

  async function manage() {
    setOpening(true);
    setError(null);
    const err = await openBillingPortal("/settings/membership");
    if (err) {
      setError(err);
      setOpening(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="divide-y divide-sand-100 overflow-hidden rounded-2xl border border-line bg-white">
        {rows.map((r) => {
          const label = r.product === "boss" ? "👑 Birdie Boss" : `⭐ Pro - ${r.tripName ?? "a tournament"}`;
          const how =
            r.source === "stripe"
              ? money(r.amountCents, r.currency) || "Paid"
              : r.source === "preview"
                ? "Free preview"
                : "Comped";
          const tag =
            r.status === "refunded" ? "Refunded" : r.status === "ended" ? "Ended" : r.subscription ? "Monthly" : null;
          return (
            <div key={r.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-black text-ink">{label}</p>
                <p className="text-xs font-semibold text-slate-500">
                  {new Date(r.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                  {" · "}
                  {how}
                </p>
              </div>
              {tag ? (
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-black ${
                    r.status === "active" ? "bg-emerald-50 text-emerald-700" : "bg-sand-100 text-slate-500"
                  }`}
                >
                  {tag}
                </span>
              ) : null}
            </div>
          );
        })}
      </div>
      {billing?.live && paidByCard ? (
        <button
          onClick={manage}
          disabled={opening}
          className="w-full rounded-2xl border border-line bg-white px-4 py-3 text-sm font-black text-ink disabled:opacity-50"
        >
          {opening ? "Opening…" : "Manage billing and receipts"}
        </button>
      ) : null}
      {error ? <p className="text-center text-xs font-bold text-red-700">{error}</p> : null}
    </div>
  );
}
