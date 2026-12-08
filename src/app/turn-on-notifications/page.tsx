"use client";

// The last first-run stop, after picking and styling a bird: get notifications
// on this phone. Tee times, scores posting and the big moments all arrive this
// way, so it's worth the 30 seconds. Always skippable, and skipped outright
// when this device is already set up.

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/features/auth/AuthContext";
import { LoadingScreen } from "@/components/ui/LoadingScreen";
import { safeNext } from "@/features/avatar/BirdGate";
import { PushSetupGuide } from "@/features/notifications/PushSetupGuide";
import { usePushStatus } from "@/features/notifications/pushSetup";

function nextPath(): string {
  if (typeof window === "undefined") return "/home";
  return safeNext(new URLSearchParams(window.location.search).get("next")) || "/home";
}

export default function TurnOnNotificationsPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const { status, refresh } = usePushStatus();

  useEffect(() => {
    if (!loading && !user) router.replace("/");
  }, [loading, user, router]);

  // Already on (or impossible here) - nothing to ask.
  useEffect(() => {
    if (status === "on" || status === "unsupported") router.replace(nextPath());
  }, [status, router]);

  if (loading || !user || status === "loading" || status === "on" || status === "unsupported") {
    return <LoadingScreen />;
  }

  return (
    <div className="min-h-screen bg-[#f7f6f1]">
      <main className="mx-auto max-w-md px-5 py-10">
        <p className="text-4xl" aria-hidden="true">
          🔔
        </p>
        <h1 className="mt-3 font-anton text-4xl leading-none tracking-tight text-ink">
          Get tee times on your phone
        </h1>
        <p className="mt-2 text-[15px] leading-6 text-slate-600">
          You&apos;ll know when you&apos;re up, when scores post and when someone makes eagle. You choose
          what buzzes in Settings.
        </p>

        <div className="mt-6">
          <PushSetupGuide
            status={status}
            onEnabled={() => {
              refresh();
              router.replace(nextPath());
            }}
          />
        </div>

        <button
          type="button"
          onClick={() => router.replace(nextPath())}
          className="mt-6 w-full rounded-2xl border border-line bg-white px-4 py-3.5 font-black text-fairway-900"
        >
          {status === "install" ? "I'll do it later" : "Skip for now"}
        </button>
      </main>
    </div>
  );
}
