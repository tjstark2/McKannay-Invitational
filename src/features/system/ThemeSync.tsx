"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { applyTheme, getTheme } from "@/lib/theme";

/** Keeps dark mode right as you move between pages, and follows the phone when set to match it. */
export function ThemeSync() {
  const path = usePathname();
  useEffect(() => {
    applyTheme(getTheme(), path ?? "/");
  }, [path]);
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!mq) return;
    const onChange = () => applyTheme();
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);
  return null;
}
