"use client";

import { useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useAuth } from "@/features/auth/AuthContext";

import { DEFAULT_PREFS, type Prefs } from "@/features/notifications/categories";
import { PushSetupGuide } from "@/features/notifications/PushSetupGuide";
import { usePushStatus } from "@/features/notifications/pushSetup";

const DEFAULTS: Prefs = DEFAULT_PREFS;

type ToggleKey = "round_day" | "my_card" | "awards" | "organizer";

const ROUND_TOGGLES: { key: ToggleKey; title: string; blurb: string }[] = [
  { key: "round_day", title: "Round day", blurb: "Groups, matchups, tee times and results." },
  { key: "my_card", title: "Your card", blurb: "Ready to sign, final score, last one to confirm." },
  { key: "awards", title: "Awards and recap", blurb: "Voting, award results and Trip Wrapped." },
];

export function NotificationSettings() {
  const { user } = useAuth();
  const { status, refresh } = usePushStatus();
  const [prefs, setPrefs] = useState<Prefs>(DEFAULTS);
  const [isOrganizer, setIsOrganizer] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const supabase = getSupabaseClient();
      if (!supabase || !user?.id) return;
      const [{ data }, { data: roles }, { data: owned }] = await Promise.all([
        supabase
          .from("notification_prefs")
          .select("round_day,live_action,my_card,awards,clubhouse_level,organizer,quiet_start,quiet_end,time_zone")
          .eq("user_id", user.id)
          .maybeSingle(),
        supabase
          .from("trip_members")
          .select("id")
          .eq("user_id", user.id)
          .eq("status", "active")
          .in("role", ["owner", "admin"])
          .limit(1),
        supabase.from("trips").select("id").eq("owner_id", user.id).limit(1),
      ]);
      if (data) setPrefs({ ...DEFAULTS, ...(data as Partial<Prefs>) });
      // Organizer alerts only mean something to people who run a tournament.
      setIsOrganizer((roles ?? []).length > 0 || (owned ?? []).length > 0);
    })();
  }, [user?.id]);

  /** Stop this device getting pushes. Other phones signed in to you keep theirs. */
  async function disable() {
    setBusy(true);
    setError(null);
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        const endpoint = sub.endpoint;
        await sub.unsubscribe();
        const supabase = getSupabaseClient();
        if (supabase) await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
      }
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't turn notifications off.");
    } finally {
      setBusy(false);
    }
  }

  async function savePref(key: keyof Prefs, value: boolean | string | number) {
    const next = { ...prefs, [key]: value };
    setPrefs(next);
    const supabase = getSupabaseClient();
    if (supabase && user?.id) {
      await supabase.from("notification_prefs").upsert(
        {
          user_id: user.id,
          ...next,
          time_zone: next.time_zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" }
      );
    }
  }

  const toggles = isOrganizer
    ? [...ROUND_TOGGLES, { key: "organizer" as const, title: "Organizer alerts", blurb: "Join requests and rounds that aren't set up yet." }]
    : ROUND_TOGGLES;

  return (
    <div className="space-y-4">
      {status === "on" ? (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3">
          <span className="text-[13px] font-black text-emerald-800">On for this device</span>
          <button
            type="button"
            onClick={disable}
            disabled={busy}
            className="text-[13px] font-bold text-emerald-800 underline disabled:opacity-50"
          >
            {busy ? "Turning off…" : "Turn off"}
          </button>
        </div>
      ) : (
        <PushSetupGuide status={status} onEnabled={refresh} />
      )}

      {error ? <p className="text-sm font-bold text-red-600">{error}</p> : null}

      <div>
        <h3 className="mb-2 px-1 text-xs font-black uppercase tracking-wide text-slate-400">
          What buzzes your phone
        </h3>
        <div className="divide-y divide-sand-100 overflow-hidden rounded-2xl border border-line bg-white">
          {toggles.map((l) => (
            <div key={l.key} className="flex items-center gap-3 px-4 py-3">
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-black text-ink">{l.title}</span>
                <span className="block text-[12px] leading-5 text-slate-500">{l.blurb}</span>
              </span>
              <Switch
                on={Boolean(prefs[l.key])}
                label={l.title}
                onChange={() => savePref(l.key, !prefs[l.key])}
              />
            </div>
          ))}

          <div className="px-4 py-3">
            <span className="block text-[14px] font-black text-ink">Live action</span>
            <Segmented
              value={prefs.live_action}
              options={[
                ["big", "Big moments"],
                ["all", "Everything"],
                ["off", "Off"],
              ]}
              onChange={(v) => savePref("live_action", v)}
            />
            <span className="mt-1.5 block text-[12px] leading-5 text-slate-500">
              {prefs.live_action === "big"
                ? "Eagles, aces, snowmen and lead changes."
                : prefs.live_action === "all"
                ? "Adds every birdie, blow-up hole and group finishing."
                : "Nothing while the round is going."}
            </span>
          </div>

          <div className="px-4 py-3">
            <span className="block text-[14px] font-black text-ink">Clubhouse chat</span>
            <Segmented
              value={prefs.clubhouse_level}
              options={[
                ["all", "Everything"],
                ["mentions", "When I'm tagged"],
                ["off", "Off"],
              ]}
              onChange={(v) => savePref("clubhouse_level", v)}
            />
            <span className="mt-1.5 block text-[12px] leading-5 text-slate-500">
              Chat comes in batches, never one buzz per message.
            </span>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-3 rounded-2xl border border-line bg-white px-4 py-3">
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-black text-ink">Quiet hours</span>
          <span className="block text-[12px] leading-5 text-slate-500">Held until morning.</span>
        </span>
        <HourSelect value={prefs.quiet_start} onChange={(h) => savePref("quiet_start", h)} label="Quiet from" />
        <span className="text-[13px] font-bold text-slate-400">to</span>
        <HourSelect value={prefs.quiet_end} onChange={(h) => savePref("quiet_end", h)} label="Quiet until" />
      </div>

      <p className="px-1 text-[12px] leading-5 text-slate-500">
        Your tee time, an organizer changing your score and anything about your account always come
        through, even in quiet hours.
      </p>
    </div>
  );
}

function Switch({ on, label, onChange }: { on: boolean; label: string; onChange: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onChange}
      className={`h-7 w-12 shrink-0 rounded-full border-2 transition ${
        on ? "border-fairway-900 bg-fairway-900" : "border-sand-200 bg-white"
      }`}
    >
      <span
        className={`block h-4 w-4 rounded-full bg-white transition ${on ? "ml-6" : "ml-1"}`}
        style={{ boxShadow: "0 1px 3px rgba(0,0,0,.25)" }}
      />
    </button>
  );
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="mt-2 flex gap-1.5">
      {options.map(([val, label]) => (
        <button
          key={val}
          type="button"
          onClick={() => onChange(val)}
          className={`flex-1 rounded-xl border-[1.5px] px-2 py-2 text-[12px] font-black ${
            value === val
              ? "border-fairway-900 bg-fairway-900 text-white"
              : "border-sand-200 text-slate-500"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function HourSelect({ value, onChange, label }: { value: number; onChange: (h: number) => void; label: string }) {
  return (
    <select
      value={value}
      aria-label={label}
      onChange={(e) => onChange(Number(e.target.value))}
      className="rounded-xl border-[1.5px] border-sand-200 bg-white px-2 py-1.5 text-[13px] font-bold"
    >
      {Array.from({ length: 24 }, (_, h) => (
        <option key={h} value={h}>
          {((h + 11) % 12) + 1}
          {h < 12 ? "am" : "pm"}
        </option>
      ))}
    </select>
  );
}
