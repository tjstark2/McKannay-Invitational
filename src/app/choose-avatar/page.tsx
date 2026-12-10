"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/features/auth/AuthContext";
import {
  fetchAvatars,
  fetchCollections,
  fetchMyAccess,
  fetchMyAvatar,
  fetchMyGrants,
  setMyAvatar,
} from "@/features/avatar/data";
import { FirstPick } from "@/features/avatar/FirstPick";
import { accentFor, type Avatar, type Collection } from "@/features/avatar/catalog";
import { safeNext } from "@/features/avatar/BirdGate";

export default function ChooseAvatarPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [avatars, setAvatars] = useState<Avatar[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [madeForYou, setMadeForYou] = useState<string[]>([]);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace("/");
      return;
    }
    let active = true;
    (async () => {
      const mine = await fetchMyAvatar();
      if (!active) return;
      // Already chosen -> this screen is first-time only.
      if (mine && mine.selectedAt) {
        router.replace(nextPath() || "/home");
        return;
      }
      const [a, c, g, access] = await Promise.all([
        fetchAvatars(),
        fetchCollections(),
        fetchMyGrants(),
        fetchMyAccess(),
      ]);
      if (!active) return;
      setAvatars(a);
      setCollections(c);
      // Custom birdies already given to this player go first.
      setMadeForYou(
        a.filter((x) => x.tier === "special" && (access?.get(x.id) ?? g.includes(x.id))).map((x) => x.id)
      );
      setReady(true);
    })();
    return () => {
      active = false;
    };
  }, [user, loading, router]);

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#06150d] text-3xl">
        ⛳
      </div>
    );
  }

  return (
    <FirstPick
      avatars={avatars}
      madeForYou={madeForYou}
      accentFor={(a) => accentFor(a, collections)}
      onComplete={async (id) => {
        const res = await setMyAvatar(id);
        if (res.ok) {
          // Last first-run stop: notifications on this phone (skips itself if already on).
          router.replace(`/turn-on-notifications?next=${encodeURIComponent(nextPath() || "/home")}`);
        }
        return res;
      }}
    />
  );
}

/** Where the player was heading before they were asked to pick a bird. */
function nextPath(): string {
  if (typeof window === "undefined") return "";
  return safeNext(new URLSearchParams(window.location.search).get("next"));
}
