"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, ChevronRight, Crown, Database, User } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { useBirdieBoss } from "@/features/account/birdieBoss";
import { AppearanceSettings } from "@/features/account/AppearanceSettings";
import { usePushStatus } from "@/features/notifications/pushSetup";
import { SettingsLabel, SettingsShell } from "@/features/account/SettingsShell";

export default function SettingsPage() {
  const { user, signOut } = useAuth();
  const router = useRouter();
  const { isBoss } = useBirdieBoss();
  const { status: push } = usePushStatus();

  const pushLine =
    push === "on"
      ? "On for this device"
      : push === "off"
      ? "Off for this device"
      : push === "install"
      ? "Not set up - takes 30 seconds"
      : push === "blocked"
      ? "Blocked in your phone's settings"
      : push === "unsupported"
      ? "Not available in this browser"
      : " ";

  return (
    <SettingsShell title="Settings" back="/profile">
      <div className="divide-y divide-sand-100 overflow-hidden rounded-2xl border border-line bg-white">
        <SettingsRow
          href="/profile/edit?from=settings"
          icon={<User className="h-[18px] w-[18px]" />}
          title="Account"
          line="Name, username, location and phone"
        />
        <SettingsRow
          href="/settings/membership"
          icon={<Crown className="h-[18px] w-[18px]" />}
          tone="gold"
          title="Membership"
          line={isBoss ? "Birdie Boss - active" : "Free - see Birdie Boss"}
        />
        <SettingsRow
          href="/settings/notifications"
          icon={<Bell className="h-[18px] w-[18px]" />}
          title="Notifications"
          line={pushLine}
        />
        <SettingsRow
          href="/settings/data"
          icon={<Database className="h-[18px] w-[18px]" />}
          title="Your data"
          line="Download or delete your account"
        />
      </div>

      <section>
        <SettingsLabel>Appearance</SettingsLabel>
        <AppearanceSettings />
      </section>

      <section className="space-y-2 pt-2">
        <button
          type="button"
          onClick={async () => {
            await signOut();
            router.replace("/");
          }}
          className="w-full rounded-2xl border border-line bg-white px-4 py-3.5 text-left font-black text-red-600"
        >
          Sign out
        </button>
        <p className="text-center text-[12px] font-semibold text-slate-400">
          Signed in as {user?.email}
        </p>
      </section>
    </SettingsShell>
  );
}

function SettingsRow({
  href,
  icon,
  title,
  line,
  tone = "green",
}: {
  href: string;
  icon: React.ReactNode;
  title: string;
  line: string;
  tone?: "green" | "gold";
}) {
  return (
    <Link href={href} className="flex items-center gap-3 px-4 py-3.5 hover:bg-sand-50">
      <span
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
          tone === "gold" ? "bg-accent/20 text-[#a07a06]" : "bg-mint/20 text-fairway-900"
        }`}
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-black text-ink">{title}</span>
        <span className="block truncate text-[13px] text-slate-500">{line}</span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
    </Link>
  );
}
