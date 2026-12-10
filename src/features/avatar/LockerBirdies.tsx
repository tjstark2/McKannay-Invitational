"use client";

// The Birdie tab of the Locker: your birdies first, then one row per
// collection with how many you have. Tap any birdie to see its card; locked
// ones say in one line how to get them.

/* eslint-disable @next/next/no-img-element */

import { useMemo, useState } from "react";
import { Sheet } from "@/features/trip/components/Sheet";
import { accentFor, logoUrl, unlockLabel, type Avatar, type Collection } from "./catalog";
import { BirdieCard } from "./BirdieCard";
import { birdVoice } from "./sounds";

type Group = { id: string; title: string; birds: Avatar[]; owned: number };

export function LockerBirdies({
  avatars,
  collections,
  access,
  grants,
  currentId,
  onUse,
}: {
  avatars: Avatar[];
  collections: Collection[];
  /** Server's answer per birdie; null on an older database. */
  access: Map<string, boolean> | null;
  grants: string[];
  currentId: string | null;
  onUse: (id: string) => Promise<{ ok: boolean; error?: string }>;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const granted = useMemo(() => new Set(grants), [grants]);
  const usable = (a: Avatar) =>
    access ? access.get(a.id) ?? false : a.tier === "special" ? granted.has(a.id) : true;

  const groups = useMemo<Group[]>(() => {
    const out: Group[] = [];
    // Custom birdies are only ever shown to the people they were made for.
    const yours = avatars.filter((a) => a.tier === "special" && usable(a));
    if (yours.length) out.push({ id: "yours", title: "Made for you", birds: yours, owned: yours.length });
    const placed = new Set(yours.map((a) => a.id));
    for (const c of collections) {
      if (c.unlock === "grant") continue;
      const birds = avatars.filter((a) => a.collectionId === c.id && a.tier !== "special");
      if (!birds.length) continue;
      birds.forEach((a) => placed.add(a.id));
      out.push({ id: c.id, title: c.name, birds, owned: birds.filter(usable).length });
    }
    const rest = avatars.filter((a) => !placed.has(a.id) && a.tier !== "special");
    if (rest.length) out.push({ id: "rest", title: "All birdies", birds: rest, owned: rest.filter(usable).length });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [avatars, collections, access, granted]);

  const open = openId ? avatars.find((a) => a.id === openId) ?? null : null;
  const openUsable = open ? usable(open) : false;
  const openCollection = open?.collectionId ? collections.find((c) => c.id === open.collectionId) : undefined;

  function tap(a: Avatar) {
    setError(null);
    setOpenId(a.id);
    birdVoice(a.id);
  }

  async function use() {
    if (!open || busy) return;
    setBusy(true);
    setError(null);
    const res = await onUse(open.id);
    setBusy(false);
    if (res.ok) setOpenId(null);
    else setError(res.error || "Couldn't switch birdies. Try again.");
  }

  return (
    <div className="space-y-6">
      {groups.map((g) => (
        <section key={g.id}>
          <div className="mb-2 flex items-baseline justify-between px-1">
            <h2 className="font-anton text-xl tracking-tight text-ink">{g.title}</h2>
            {g.id !== "yours" ? (
              <span className="text-xs font-black text-slate-400">
                {g.owned} of {g.birds.length}
              </span>
            ) : null}
          </div>
          <div className="grid grid-cols-4 gap-3 rounded-3xl border border-line bg-white p-3">
            {g.birds.map((a) => {
              const ok = usable(a);
              const on = a.id === currentId;
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => tap(a)}
                  aria-label={`${a.name} - ${a.klass}${on ? " (wearing)" : ""}${ok ? "" : " (locked)"}`}
                  className="flex flex-col items-center gap-1"
                >
                  <span
                    className={`relative block aspect-square w-full rounded-full ${
                      on ? "ring-4 ring-accent" : "ring-1 ring-line"
                    }`}
                  >
                    <img
                      src={logoUrl(a.id)}
                      alt=""
                      draggable={false}
                      className={`h-full w-full rounded-full ${ok ? "" : "opacity-45 grayscale"}`}
                    />
                    {!ok ? (
                      <span className="absolute -bottom-0.5 -right-0.5 rounded-full bg-ink px-1.5 py-0.5 text-[10px]">
                        🔒
                      </span>
                    ) : null}
                  </span>
                  <span className={`w-full truncate text-center text-[11px] font-bold ${on ? "text-ink" : "text-slate-500"}`}>
                    {a.name}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ))}

      <Sheet open={Boolean(open)} onClose={() => setOpenId(null)} label={open ? `${open.name} card` : "Birdie"}>
        {open ? (
          <div className="flex flex-col items-center pb-2">
            <BirdieCard
              avatar={open}
              accent={accentFor(open, collections)}
              width={240}
              locked={!openUsable}
            />
            {openCollection ? (
              <p className="mt-3 text-xs font-black text-slate-400">{openCollection.name}</p>
            ) : null}
            {error ? <p className="mt-2 text-sm font-bold text-[#c0392b]">{error}</p> : null}
            {open.id === currentId ? (
              <p className="mt-4 w-full rounded-2xl bg-fairway-50 py-3.5 text-center font-black text-fairway-900">
                You&apos;re wearing this one
              </p>
            ) : openUsable ? (
              <button
                type="button"
                onClick={use}
                disabled={busy}
                className="mt-4 w-full rounded-2xl bg-fairway-900 py-3.5 font-black text-white disabled:opacity-60"
              >
                {busy ? "Saving..." : `Use ${open.name}`}
              </button>
            ) : (
              <p className="mt-4 w-full rounded-2xl bg-sand-50 py-3.5 text-center font-black text-slate-500">
                🔒 {unlockLabel(openCollection?.unlock)}
              </p>
            )}
          </div>
        ) : null}
      </Sheet>
    </div>
  );
}
