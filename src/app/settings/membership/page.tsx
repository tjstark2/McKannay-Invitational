"use client";

import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import { ActivationCode } from "@/features/pro/ActivationCode";
import { BOSS_FEATURES, useBirdieBoss } from "@/features/account/birdieBoss";
import { PurchaseHistory } from "@/features/account/PurchaseHistory";
import { SettingsShell } from "@/features/account/SettingsShell";
import { priceNote, useBillingConfig } from "@/lib/billing";

export default function MembershipPage() {
  const { isBoss, upgrade } = useBirdieBoss();
  const billing = useBillingConfig();
  const [upgrading, setUpgrading] = useState(false);
  const [bossError, setBossError] = useState<string | null>(null);
  const [showFeatures, setShowFeatures] = useState(false);
  // Back from Stripe: ?upgraded=boss (done) or ?upgraded=pending (paid, still landing).
  const [upgradedNote, setUpgradedNote] = useState<string | null>(null);
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get("upgraded");
    if (v === "boss") setUpgradedNote("You're a Birdie Boss. Every bird is yours - go pick one.");
    else if (v === "pending") setUpgradedNote("Payment received - Boss switches on within a minute. Refresh if you don't see the crown.");
  }, []);

  async function becomeBoss() {
    setUpgrading(true);
    try {
      const r = await upgrade();
      if (r.error) setBossError(r.error);
    } finally {
      setUpgrading(false);
    }
  }

  return (
    <SettingsShell title="Membership">
      {upgradedNote ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-black text-emerald-800">
          👑 {upgradedNote}
        </div>
      ) : null}

      {isBoss ? (
        <div className="overflow-hidden rounded-2xl border-2 border-accent/40">
          <div className="flex items-center justify-between gap-3 bg-gradient-to-br from-[#1d1402] to-[#3a2a06] px-5 py-4">
            <div>
              <p className="font-anton text-2xl tracking-tight text-white">👑 Birdie Boss</p>
              <p className="mt-0.5 text-sm font-semibold text-[#f5e6bf]">
                Your perks travel with you to every tournament.
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-accent px-3 py-1 text-xs font-black uppercase tracking-wide text-[#1d1402]">
              Active
            </span>
          </div>
          <div className="bg-[#fffdf6] px-5 py-3">
            <button
              type="button"
              onClick={() => setShowFeatures((s) => !s)}
              className="flex w-full items-center justify-between text-sm font-black text-[#a07a06]"
            >
              See what&apos;s included
              <ChevronDown size={18} className={`transition ${showFeatures ? "rotate-180" : ""}`} />
            </button>
            {showFeatures ? <FeatureList /> : null}
          </div>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border-2 border-accent/50">
          <div className="relative bg-gradient-to-br from-[#1d1402] to-[#3a2a06] px-5 py-4 text-white">
            <span className="absolute right-4 top-3 text-2xl">👑</span>
            <p className="font-anton text-2xl tracking-tight">Birdie Boss</p>
            <p className="mt-0.5 text-sm font-semibold text-[#f5e6bf]">
              Your personal upgrade - travels with you to every tournament.
            </p>
          </div>
          <div className="bg-[#fffdf6] px-5 py-4">
            <FeatureList />
            <div className="mt-3 rounded-xl bg-sand-50 p-3 text-center text-xs font-bold text-slate-500">
              {priceNote(billing, "boss")}
            </div>
            <button
              type="button"
              onClick={becomeBoss}
              disabled={upgrading}
              className="mt-3 w-full rounded-2xl bg-accent px-4 py-3.5 font-black text-[#1d1402] disabled:opacity-50"
            >
              {upgrading ? "Upgrading…" : "Become a Birdie Boss"}
            </button>
            {bossError ? <p className="mt-2 text-center text-xs font-bold text-red-700">{bossError}</p> : null}
            <ActivationCode onActivated={() => window.location.reload()} />
          </div>
        </div>
      )}

      <PurchaseHistory />
    </SettingsShell>
  );
}

function FeatureList() {
  return (
    <div className="mt-1 space-y-2">
      {BOSS_FEATURES.map((f) => (
        <div key={f} className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent/20 text-[11px] font-black text-[#a07a06]">
            ✓
          </span>
          <span className="text-sm font-semibold text-slate-600">{f}</span>
        </div>
      ))}
    </div>
  );
}
