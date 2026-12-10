"use client";

// The Locker: one place to change how you look - birdie, border, nameplate.
// It replaces /profile/avatar and /profile/customize. Everything saves the
// moment you choose it.

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Check } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { getSupabaseClient } from "@/lib/supabase/client";
import { LoadingScreen } from "@/components/ui/LoadingScreen";
import { BrandHeaderMark } from "@/features/trip/components/Brand";
import { AvatarFrame } from "@/features/cosmetics/AvatarFrame";
import { FramePicker } from "@/features/cosmetics/FramePicker";
import { NameplatePicker } from "@/features/cosmetics/NameplatePicker";
import { useCosmetics } from "@/features/cosmetics/useCosmetics";
import { taglineForClass } from "@/features/cosmetics/taglines";
import { LockerBirdies } from "@/features/avatar/LockerBirdies";
import {
  fetchAvatars,
  fetchCollections,
  fetchMyAccess,
  fetchMyGrants,
  setMyAvatar,
} from "@/features/avatar/data";
import type { Avatar, Collection } from "@/features/avatar/catalog";

type Tab = "birdie" | "border" | "nameplate";
const TABS: { id: Tab; label: string }[] = [
  { id: "birdie", label: "Birdie" },
  { id: "border", label: "Border" },
  { id: "nameplate", label: "Nameplate" },
];

export default function LockerPage() {
  return (
    <Suspense fallback={<LoadingScreen />}>
      <Locker />
    </Suspense>
  );
}

function Locker() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const onboarding = params.get("onboarding") === "1";
  const startTab = params.get("tab");
  const exitTo = onboarding ? "/home" : "/profile";
  const { frameId } = useCosmetics();

  const [tab, setTab] = useState<Tab>(
    startTab === "border" || startTab === "nameplate" ? startTab : "birdie"
  );
  const [ready, setReady] = useState(false);
  const [name, setName] = useState("You");
  const [avatarId, setAvatarId] = useState<string | null>(null);
  const [avatars, setAvatars] = useState<Avatar[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [access, setAccess] = useState<Map<string, boolean> | null>(null);
  const [grants, setGrants] = useState<string[]>([]);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace("/");
      return;
    }
    const supabase = getSupabaseClient();
    if (!supabase) {
      setReady(true);
      return;
    }
    let active = true;
    (async () => {
      const [prof, a, c, acc, g] = await Promise.all([
        supabase
          .from("profiles")
          .select("avatar_id,first_name,last_name,username")
          .eq("id", user.id)
          .maybeSingle(),
        fetchAvatars(),
        fetchCollections(),
        fetchMyAccess(),
        fetchMyGrants(),
      ]);
      if (!active) return;
      const p = prof.data;
      setAvatarId((p?.avatar_id as string) ?? null);
      setName(
        [p?.first_name, p?.last_name].filter(Boolean).join(" ") || (p?.username as string) || user.email || "You"
      );
      setAvatars(a);
      setCollections(c);
      setAccess(acc);
      setGrants(g);
      setReady(true);
    })();
    return () => {
      active = false;
    };
  }, [user, loading, router]);

  if (loading || !user || !ready) return <LoadingScreen />;

  const current = avatars.find((a) => a.id === avatarId) ?? null;
  const tagline = current?.tagline ?? taglineForClass(current?.klass);

  return (
    <div className="min-h-screen bg-[#f7f6f1]">
      <header className="sticky top-0 z-50 border-b border-sand-100 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center justify-between px-5 py-3">
          <BrandHeaderMark />
          <button onClick={() => router.push(exitTo)} className="text-sm font-black text-fairway-900">
            Done
          </button>
        </div>
        {/* Your look, always in view while you change it */}
        <div className="mx-auto max-w-2xl px-5 pb-3">
          <div className="flex items-center gap-3 rounded-3xl bg-gradient-to-br from-fairway-900 to-fairway-700 p-3 pr-4">
            <AvatarFrame frameId={frameId} avatarId={avatarId} name={name} size={64} />
            <div className="min-w-0">
              <p className="truncate font-anton text-xl leading-tight text-white">{name}</p>
              <p className="truncate text-xs font-semibold text-mint">
                {current ? `${current.name} - ${current.klass}` : "Pick a birdie"}
              </p>
              {tagline ? <p className="truncate text-xs text-white/70">{tagline}</p> : null}
            </div>
          </div>
          <div className="mt-3 flex gap-1 rounded-2xl border border-line bg-white p-1" role="tablist">
            {TABS.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`flex-1 rounded-xl py-2.5 text-sm font-black ${
                  tab === t.id ? "bg-fairway-900 text-white" : "text-slate-500"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-5 pb-28 pt-5">
        {onboarding ? (
          <p className="mb-4 text-sm font-semibold text-fairway-900">
            Last step - pick a border and nameplate, then tap Done to jump in.
          </p>
        ) : null}
        {tab === "birdie" ? (
          <LockerBirdies
            avatars={avatars}
            collections={collections}
            access={access}
            grants={grants}
            currentId={avatarId}
            onUse={async (id) => {
              const res = await setMyAvatar(id);
              if (res.ok) setAvatarId(id);
              return res;
            }}
          />
        ) : tab === "border" ? (
          <FramePicker avatarId={avatarId} />
        ) : (
          <NameplatePicker avatarId={avatarId} name={name} title={tagline} hcp="8.4" wins="12" />
        )}
      </main>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-5 py-3">
          <span className="inline-flex items-center gap-1.5 text-sm font-bold text-green">
            <Check size={16} /> Saved automatically
          </span>
          <button
            onClick={() => router.push(exitTo)}
            className="rounded-2xl bg-fairway-900 px-7 py-2.5 font-black text-white"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
