"use client";

// A card on Home and in The Nest for anyone whose phone isn't getting
// notifications yet. "Set it up" opens the walkthrough right in the card;
// "Later" hides it on this phone for a few days. Phones only - a laptop
// doesn't need nagging about tee times.

import { useEffect, useState } from "react";
import { BellRing, X } from "lucide-react";
import { PushSetupGuide } from "@/features/notifications/PushSetupGuide";
import {
  isAndroid,
  isIos,
  nudgeSnoozed,
  snoozeNudge,
  usePushStatus,
} from "@/features/notifications/pushSetup";

export function PushNudge() {
  const { status, refresh } = usePushStatus();
  const [show, setShow] = useState(false);
  const [open, setOpen] = useState(false);
  const [justEnabled, setJustEnabled] = useState(false);

  useEffect(() => {
    setShow((isIos() || isAndroid()) && !nudgeSnoozed());
  }, []);

  if (!show) return null;
  if (justEnabled) {
    return <PushSetupGuide status="on" />;
  }
  if (status !== "off" && status !== "install" && status !== "blocked") return null;

  return (
    <div className="rounded-2xl border-[1.5px] border-accent bg-[#fffdf6] p-4">
      <div className="flex items-start gap-3">
        <BellRing className="mt-0.5 h-6 w-6 shrink-0 text-[#a07a06]" />
        <div className="min-w-0 flex-1">
          <p className="font-black text-ink">Get tee times on your phone</p>
          <p className="mt-0.5 text-[13px] leading-5 text-slate-600">
            Takes 30 seconds. You&apos;ll know when you&apos;re up, when scores post and who made eagle.
          </p>
        </div>
        <button
          type="button"
          aria-label="Hide for now"
          onClick={() => {
            snoozeNudge();
            setShow(false);
          }}
          className="-mr-1 -mt-1 rounded-full p-1 text-slate-400 hover:bg-sand-50"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {open ? (
        <div className="mt-4">
          <PushSetupGuide
            status={status}
            onEnabled={() => {
              setJustEnabled(true);
              refresh();
            }}
          />
        </div>
      ) : (
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="flex-1 rounded-xl bg-fairway-900 px-4 py-2.5 text-sm font-black text-white"
          >
            Set it up
          </button>
          <button
            type="button"
            onClick={() => {
              snoozeNudge();
              setShow(false);
            }}
            className="rounded-xl px-4 py-2.5 text-sm font-bold text-slate-500"
          >
            Later
          </button>
        </div>
      )}
    </div>
  );
}
