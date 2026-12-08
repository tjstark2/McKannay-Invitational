"use client";

// The frame every Settings screen shares: a back arrow, a title, and the
// signed-in check. Profile is about you; Settings is how the app behaves.

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { LoadingScreen } from "@/components/ui/LoadingScreen";

export function SettingsShell({
  title,
  back = "/settings",
  children,
}: {
  title: string;
  back?: string;
  children: React.ReactNode;
}) {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) router.replace("/");
  }, [loading, user, router]);

  if (loading || !user) return <LoadingScreen />;

  return (
    <div className="min-h-screen bg-[#f7f6f1]">
      <header className="relative z-50 border-b border-sand-100 bg-white/80 backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center gap-2 px-3 py-3">
          <button
            type="button"
            onClick={() => router.push(back)}
            aria-label="Back"
            className="flex h-9 w-9 items-center justify-center rounded-full text-fairway-900 hover:bg-sand-50"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="font-anton text-2xl tracking-tight text-ink">{title}</h1>
        </div>
      </header>
      <main className="mx-auto max-w-2xl space-y-5 px-5 py-6">{children}</main>
    </div>
  );
}

/** Small grey heading above a group of rows. */
export function SettingsLabel({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="mb-2 px-1 text-xs font-black uppercase tracking-wide text-slate-400">
      {children}
    </h2>
  );
}
