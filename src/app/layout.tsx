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
import "./dark.css";
import { AuthProvider } from "@/features/auth/AuthContext";
import { BirdGate } from "@/features/avatar/BirdGate";
import { ErrorListener } from "@/features/system/ErrorListener";
import { ScoreSync } from "@/features/system/ScoreSync";
import { ThemeSync } from "@/features/system/ThemeSync";
import { THEME_BOOT_SCRIPT } from "@/lib/theme";

const SITE = process.env.NEXT_PUBLIC_SITE_URL || "https://www.tourneybirdie.com";
const DESCRIPTION = "Your golf trip, run like a real tournament: teams, matches, handicaps done properly, live scores on every phone, and awards at the end.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "TourneyBirdie" },
  title: "TourneyBirdie - golf trip tournaments made easy",
  description: DESCRIPTION,
  // What iMessage, WhatsApp and Slack show when a link is shared.
  openGraph: {
    type: "website",
    siteName: "TourneyBirdie",
    title: "TourneyBirdie - your golf trip, run like a real tournament",
    description: DESCRIPTION,
    url: "/",
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "TourneyBirdie - your golf trip, run like a real tournament" }],
  },
  twitter: { card: "summary_large_image", title: "TourneyBirdie", description: DESCRIPTION, images: ["/og.png"] },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body>
        <ThemeSync />
        <AuthProvider>
          <ErrorListener />
          <ScoreSync />
          <BirdGate />
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}
