"use client";

// A birdie's card, drawn by the app: the badge, a line in the collection's
// color, the name, the class and the tagline. New birdies only need their
// badge image - no hand-made card picture with the text baked in.

/* eslint-disable @next/next/no-img-element */

import { logoUrl, type Avatar } from "./catalog";

export function BirdieCard({
  avatar,
  accent,
  width = 260,
  locked = false,
}: {
  avatar: Pick<Avatar, "id" | "name" | "klass" | "tagline">;
  /** Line color - the collection's ring color. */
  accent?: string | null;
  width?: number;
  locked?: boolean;
}) {
  const u = width / 440; // sizes follow the original 440px card
  return (
    <div
      className="relative flex flex-col items-center overflow-hidden text-center shadow-xl"
      style={{
        width,
        aspectRatio: "440 / 577",
        borderRadius: 22 * u,
        background: "linear-gradient(180deg,#fcf8ec 0%,#f0e8d4 100%)",
      }}
    >
      <img
        src={logoUrl(avatar.id)}
        alt=""
        draggable={false}
        style={{
          width: 300 * u,
          height: 300 * u,
          marginTop: 30 * u,
          filter: locked ? "grayscale(1) brightness(.85)" : undefined,
          opacity: locked ? 0.7 : 1,
        }}
      />
      <span
        aria-hidden
        style={{
          width: 66 * u,
          height: Math.max(2, 4 * u),
          marginTop: 50 * u,
          borderRadius: 4,
          background: accent || "#2f6b3a",
        }}
      />
      <span
        className="font-anton leading-none text-ink"
        // Long names ("Prairie Falcon") shrink to stay on one line.
        style={{ fontSize: 44 * u * Math.min(1, 11 / Math.max(1, avatar.name.length)), marginTop: 16 * u, whiteSpace: "nowrap" }}
      >
        {avatar.name}
      </span>
      <span
        className="font-black uppercase"
        style={{ fontSize: 15 * u, letterSpacing: "0.14em", color: "#2b492a", marginTop: 10 * u }}
      >
        {avatar.klass}
      </span>
      {avatar.tagline ? (
        <span
          className="px-4 text-slate-600"
          style={{ fontSize: 17 * u, marginTop: 12 * u, lineHeight: 1.3 }}
        >
          {avatar.tagline}
        </span>
      ) : null}
      {locked ? (
        <span
          className="absolute rounded-full bg-ink/85 font-black text-white"
          style={{ top: 14 * u, right: 14 * u, fontSize: 14 * u, padding: `${5 * u}px ${12 * u}px` }}
        >
          🔒 Locked
        </span>
      ) : null}
    </div>
  );
}
