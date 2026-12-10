"use client";

// A new player's first birdie: six to choose from, tap to see the card, then
// "This is me". No tabs, no locks, nothing for sale - the rest of the flock
// lives in the Locker for later.

/* eslint-disable @next/next/no-img-element */

import { useMemo, useState } from "react";
import { STARTER_IDS, logoUrl, type Avatar } from "./catalog";
import { BirdieCard } from "./BirdieCard";
import { birdVoice } from "./sounds";

export function FirstPick({
  avatars,
  madeForYou,
  accentFor,
  onComplete,
}: {
  avatars: Avatar[];
  /** Custom birdies this player already has (shown first). */
  madeForYou: string[];
  accentFor: (a: Avatar) => string | null;
  onComplete: (avatarId: string) => Promise<{ ok: boolean; error?: string }>;
}) {
  const starters = useMemo(() => {
    const inCollection = avatars.filter((a) => a.collectionId === "starter_six");
    const list = inCollection.length
      ? inCollection
      : STARTER_IDS.map((id) => avatars.find((a) => a.id === id)).filter((a): a is Avatar => Boolean(a));
    return list.slice(0, 6);
  }, [avatars]);
  const mine = useMemo(
    () => madeForYou.map((id) => avatars.find((a) => a.id === id)).filter((a): a is Avatar => Boolean(a)),
    [avatars, madeForYou]
  );

  const [selectedId, setSelectedId] = useState<string>(mine[0]?.id ?? starters[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const selected = avatars.find((a) => a.id === selectedId) ?? starters[0];

  function pick(id: string) {
    setSelectedId(id);
    setError(null);
    birdVoice(id);
  }

  async function save() {
    if (!selected || busy) return;
    setBusy(true);
    setError(null);
    const res = await onComplete(selected.id);
    if (!res.ok) {
      setError(res.error || "Couldn't save your birdie. Try again.");
      setBusy(false);
    }
    // On success the page moves on.
  }

  const tile = (a: Avatar) => {
    const on = a.id === selectedId;
    return (
      <button
        key={a.id}
        type="button"
        onClick={() => pick(a.id)}
        aria-pressed={on}
        aria-label={`${a.name} - ${a.klass}`}
        className={`relative mx-auto aspect-square w-full max-w-[96px] rounded-full transition ${
          on ? "scale-105 ring-4 ring-accent" : "ring-1 ring-white/15 opacity-80"
        }`}
      >
        <img src={logoUrl(a.id)} alt="" className="h-full w-full rounded-full" draggable={false} />
      </button>
    );
  };

  return (
    <div
      className="flex min-h-screen justify-center text-white"
      style={{ background: "radial-gradient(circle at 50% 18%, #17633a 0%, #0b3d25 45%, #06150d 100%)" }}
    >
      <style>{`@keyframes tb-card-in{from{transform:perspective(900px) rotateY(80deg);opacity:.2}to{transform:none;opacity:1}}`}</style>
      <div className="flex w-full max-w-md flex-col px-5 pb-40 pt-8">
        <h1 className="text-center font-anton text-4xl leading-tight tracking-tight">Pick your birdie</h1>
        <p className="mx-auto mt-1 max-w-xs text-center text-sm text-white/75">
          It&apos;s you on every leaderboard, scorecard and chat. You can change it anytime.
        </p>

        <div className="mt-5 flex justify-center">
          {selected ? (
            <div
              key={selected.id}
              className="motion-safe:[animation:tb-card-in_.45s_ease-out]"
            >
              <BirdieCard avatar={selected} accent={accentFor(selected)} width={230} />
            </div>
          ) : null}
        </div>

        {mine.length ? (
          <>
            <p className="mt-6 text-center text-xs font-black text-accent">Made for you</p>
            <div className="mt-2 flex justify-center gap-4">
              {mine.map((a) => (
                <div key={a.id} className="w-20">
                  {tile(a)}
                </div>
              ))}
            </div>
          </>
        ) : null}

        <div className="mt-6 grid grid-cols-3 gap-4">{starters.map(tile)}</div>
      </div>

      <div className="fixed inset-x-0 bottom-0 bg-gradient-to-t from-[#06150d] via-[#06150d]/95 to-transparent px-5 pb-6 pt-8">
        <div className="mx-auto max-w-md text-center">
          {error ? <p className="mb-2 text-sm font-bold text-[#ffb4b4]">{error}</p> : null}
          <button
            type="button"
            onClick={save}
            disabled={!selected || busy}
            className="w-full rounded-2xl bg-accent py-4 text-lg font-black text-ink shadow-lg disabled:opacity-60"
          >
            {busy ? "Saving..." : "This is me"}
          </button>
          <p className="mt-2 text-xs text-white/60">More birdies in your Locker.</p>
        </div>
      </div>
    </div>
  );
}
