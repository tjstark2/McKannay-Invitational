import type { Metadata } from "next";
import "@fontsource/montserrat/600.css";
import "@fontsource/montserrat/700.css";
import "@fontsource/montserrat/800.css";
import "@fontsource/montserrat/900.css";
import "@fontsource/anton/400.css";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/inter/800.css";
import "./globals.css";
import { AuthProvider } from "@/features/auth/AuthContext";
import { BirdGate } from "@/features/avatar/BirdGate";
import { ErrorListener } from "@/features/system/ErrorListener";

export const metadata: Metadata = {
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "TourneyBirdie" },
  title: "TourneyBirdie",
  description: "Create. Invite. Crown. Golf tournaments made easy.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AuthProvider>
          <ErrorListener />
          <BirdGate />
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}
