"use client";

import { useEffect } from "react";
import { reportError } from "@/lib/errorReport";

/** Shown when a screen crashes, instead of a blank page. The crash is reported. */
export default function ErrorScreen({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportError(error, "screen", error.digest ? { digest: error.digest } : undefined);
  }, [error]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-white px-6 text-center">
      <img src="/brand/clubhouse.png" alt="" className="h-20 w-auto" />
      <h1 className="text-xl font-black text-ink">That one went in the water</h1>
      <p className="max-w-xs text-sm font-semibold text-slate-500">
        Something broke on this screen. It has been reported, and your scores are safe - they save as you go.
      </p>
      <div className="flex w-full max-w-xs flex-col gap-2">
        <button onClick={reset} className="w-full rounded-2xl bg-fairway-900 px-4 py-3.5 font-black text-white">
          Try again
        </button>
        <a href="/home" className="w-full rounded-2xl border border-line bg-white px-4 py-3.5 font-black text-ink">
          Back to home
        </a>
      </div>
    </div>
  );
}
