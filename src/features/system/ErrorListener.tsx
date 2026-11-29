"use client";

import { useEffect } from "react";
import { reportError } from "@/lib/errorReport";

/** Catches errors nothing else did (a failed promise, a script error) and reports them. */
export function ErrorListener() {
  useEffect(() => {
    const onError = (ev: ErrorEvent) => reportError(ev.error ?? ev.message, "window");
    const onRejection = (ev: PromiseRejectionEvent) => reportError(ev.reason, "promise");
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}
