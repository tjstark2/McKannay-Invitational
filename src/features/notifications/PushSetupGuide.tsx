"use client";

// The walkthrough for getting notifications on this phone. It works out what
// kind of device it's on and shows only the steps that apply: four steps on an
// iPhone in Safari, one button on Android or the home-screen app.

import { useState } from "react";
import { BellRing, CheckCircle2, Share, SquarePlus } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { enablePush, isIos, type PushStatus } from "@/features/notifications/pushSetup";

export function PushSetupGuide({
  status,
  onEnabled,
}: {
  status: PushStatus;
  onEnabled?: () => void;
}) {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function turnOn() {
    if (!user?.id) return;
    setBusy(true);
    setError(null);
    try {
      await enablePush(user.id);
      onEnabled?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't turn notifications on.");
    } finally {
      setBusy(false);
    }
  }

  if (status === "loading") {
    return <div className="h-24 animate-pulse rounded-2xl bg-white" aria-busy="true" />;
  }

  if (status === "on") {
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3">
        <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-700" />
        <p className="text-[14px] font-black text-emerald-800">
          You&apos;re all set - notifications are on for this phone.
        </p>
      </div>
    );
  }

  if (status === "install") {
    return (
      <div className="space-y-3">
        <p className="text-[14px] leading-6 text-slate-600">
          iPhone only allows notifications from the TourneyBirdie app on your home screen. It takes
          four quick steps:
        </p>
        <ol className="divide-y divide-sand-100 overflow-hidden rounded-2xl border border-line bg-white">
          <Step n={1}>
            Tap the <b>Share</b> button <Share className="mx-0.5 inline h-4 w-4 -translate-y-0.5" aria-hidden="true" /> at
            the bottom of Safari (or the top on iPad).
          </Step>
          <Step n={2}>
            Scroll down and tap <b>Add to Home Screen</b>{" "}
            <SquarePlus className="mx-0.5 inline h-4 w-4 -translate-y-0.5" aria-hidden="true" />, keep the name
            &quot;TourneyBirdie&quot;, then tap <b>Add</b>.
          </Step>
          <Step n={3}>
            Close Safari and open <b>TourneyBirdie</b> from your home screen. Sign in again - the app keeps
            its own sign-in.
          </Step>
          <Step n={4}>
            Tap <b>Turn on notifications</b> when it asks, then tap <b>Allow</b>.
          </Step>
        </ol>
        <p className="px-1 text-[12px] leading-5 text-slate-500">
          Using Chrome on iPhone? Open tourneybirdie.com in Safari first - only Safari can add it to the
          home screen.
        </p>
      </div>
    );
  }

  if (status === "blocked") {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-[13px] leading-6 text-amber-900">
        <p className="font-black">Notifications are blocked on this phone.</p>
        {isIos() ? (
          <p className="mt-1">
            Open your iPhone&apos;s <b>Settings</b>, tap <b>Notifications</b>, find <b>TourneyBirdie</b> and
            switch on <b>Allow Notifications</b>. Then come back here.
          </p>
        ) : (
          <p className="mt-1">
            Tap the icon to the left of the web address, open <b>Permissions</b> or <b>Site settings</b>, and
            set <b>Notifications</b> to <b>Allow</b>. Then come back here.
          </p>
        )}
      </div>
    );
  }

  if (status === "unsupported") {
    return (
      <p className="rounded-2xl border border-line bg-white p-4 text-[13px] leading-6 text-slate-600">
        This browser can&apos;t show notifications. Open tourneybirdie.com in <b>Safari</b> on iPhone or{" "}
        <b>Chrome</b> on Android.
      </p>
    );
  }

  // "off": one tap away.
  return (
    <div className="space-y-2">
      <p className="text-[14px] leading-6 text-slate-600">
        Tap the button and your phone will ask - tap <b>Allow</b>.
      </p>
      <button
        type="button"
        onClick={turnOn}
        disabled={busy}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-fairway-900 px-4 py-3.5 font-black text-white disabled:opacity-50"
      >
        <BellRing className="h-5 w-5" />
        {busy ? "Turning on…" : "Turn on notifications"}
      </button>
      {error ? <p className="text-sm font-bold text-red-600">{error}</p> : null}
    </div>
  );
}

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-fairway-900 text-[12px] font-black text-white">
        {n}
      </span>
      <span className="text-[14px] leading-6 text-ink [&_b]:font-black">{children}</span>
    </li>
  );
}
