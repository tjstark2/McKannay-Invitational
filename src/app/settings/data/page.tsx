"use client";

import { AccountDangerZone } from "@/features/account/AccountDangerZone";
import { SettingsShell } from "@/features/account/SettingsShell";

export default function YourDataPage() {
  return (
    <SettingsShell title="Your data">
      <p className="px-1 text-[13px] leading-5 text-slate-500">
        Download a copy of everything TourneyBirdie keeps about you, or delete your account.
      </p>
      <AccountDangerZone />
    </SettingsShell>
  );
}
