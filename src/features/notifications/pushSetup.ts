"use client";

// Everything about getting THIS device to receive notifications, in one place:
// what kind of phone it is, whether it's already set up, and turning it on.
// Settings, the first-run walkthrough and the card in The Nest all use it, so
// they can never disagree about whether you're set up.

import { useCallback, useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase/client";
import { DEFAULT_PREFS, type Prefs } from "@/features/notifications/categories";

export function isIos(): boolean {
  if (typeof navigator === "undefined") return false;
  // iPadOS reports itself as a Mac; the touch check catches it.
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

export function isAndroid(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Android/i.test(navigator.userAgent);
}

/** Opened from the home-screen icon rather than a browser tab. */
export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

export function pushSupported(): boolean {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window;
}

/**
 * Where this device stands:
 *  - on: subscribed, nothing to do
 *  - off: can be turned on with one tap
 *  - install: iPhone in Safari - has to be added to the home screen first
 *  - blocked: the person said no to the browser prompt; only phone settings can undo it
 *  - unsupported: this browser can't do it at all
 */
export type PushStatus = "loading" | "on" | "off" | "install" | "blocked" | "unsupported";

async function readStatus(): Promise<PushStatus> {
  if (isIos() && !isStandalone()) return "install";
  if (!pushSupported()) return "unsupported";
  if (typeof Notification !== "undefined" && Notification.permission === "denied") return "blocked";
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    return sub ? "on" : "off";
  } catch {
    return "off";
  }
}

export function usePushStatus(): { status: PushStatus; refresh: () => void } {
  const [status, setStatus] = useState<PushStatus>("loading");
  const refresh = useCallback(() => {
    void readStatus().then(setStatus);
  }, []);
  useEffect(() => {
    let alive = true;
    void readStatus().then((s) => {
      if (alive) setStatus(s);
    });
    return () => {
      alive = false;
    };
  }, []);
  return { status, refresh };
}

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

/**
 * Ask the browser for permission, subscribe this device and save it. Also
 * saves the person's time zone so quiet hours run on their clock. Throws a
 * plain-English error if anything stops it.
 */
export async function enablePush(userId: string, prefs?: Prefs): Promise<void> {
  const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!key) throw new Error("Notifications aren't switched on for this app yet.");
  const reg = await navigator.serviceWorker.register("/sw.js");
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new Error(
      permission === "denied"
        ? "Notifications are blocked for TourneyBirdie. Turn them on in your phone's settings, then try again."
        : "You'll need to tap Allow to get notifications."
    );
  }
  const sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(key),
  });
  const json = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
  const supabase = getSupabaseClient();
  if (!supabase || !json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return;
  await supabase.from("push_subscriptions").upsert(
    {
      user_id: userId,
      endpoint: json.endpoint,
      p256dh: json.keys.p256dh,
      auth: json.keys.auth,
      user_agent: navigator.userAgent,
    },
    { onConflict: "endpoint" }
  );
  // Save their clock with the subscription. Without it quiet hours ran on UTC
  // (10pm-6am UTC is 2pm-10pm in California) for anyone who never opened
  // these settings - pushes held through the afternoon round.
  let current: Prefs | undefined = prefs;
  if (!current) {
    const { data } = await supabase
      .from("notification_prefs")
      .select("round_day,live_action,my_card,awards,clubhouse_level,organizer,quiet_start,quiet_end,time_zone")
      .eq("user_id", userId)
      .maybeSingle();
    current = { ...DEFAULT_PREFS, ...((data ?? {}) as Partial<Prefs>) };
  }
  await supabase.from("notification_prefs").upsert(
    {
      user_id: userId,
      ...current,
      time_zone: current.time_zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" }
  );
}

/** "Later" on the setup card hides it on this device for a few days, not forever. */
const SNOOZE_KEY = "tb_push_nudge_snoozed_until";
const SNOOZE_DAYS = 3;

export function nudgeSnoozed(): boolean {
  try {
    const until = Number(localStorage.getItem(SNOOZE_KEY) ?? 0);
    return until > Date.now();
  } catch {
    return false;
  }
}

export function snoozeNudge(): void {
  try {
    localStorage.setItem(SNOOZE_KEY, String(Date.now() + SNOOZE_DAYS * 86400000));
  } catch {
    /* private mode - the card just comes back next visit */
  }
}
