"use client";

import { useEffect } from "react";
import { reportError } from "@/lib/errorReport";

/** Last line of defence: the whole app failed to render. Plain styles on purpose. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportError(error, "app", error.digest ? { digest: error.digest } : undefined);
  }, [error]);

  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", margin: 0 }}>
        <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 16, padding: 24, textAlign: "center" }}>
          <h1 style={{ fontSize: 20, fontWeight: 900, color: "#0b2418", margin: 0 }}>That one went in the water</h1>
          <p style={{ fontSize: 14, color: "#64748b", maxWidth: 300, margin: 0 }}>
            Something broke. It has been reported, and your scores are safe.
          </p>
          <button
            onClick={reset}
            style={{ background: "#13643f", color: "white", border: 0, borderRadius: 16, padding: "14px 24px", fontWeight: 900, fontSize: 15 }}
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
