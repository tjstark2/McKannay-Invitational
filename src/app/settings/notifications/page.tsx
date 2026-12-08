"use client";

import { NotificationSettings } from "@/features/account/NotificationSettings";
import { NotificationHistory } from "@/features/notifications/NotificationHistory";
import { SettingsShell } from "@/features/account/SettingsShell";

export default function NotificationsSettingsPage() {
  return (
    <SettingsShell title="Notifications">
      <NotificationSettings />
      <section className="border-t border-sand-100 pt-5">
        <NotificationHistory />
      </section>
    </SettingsShell>
  );
}
