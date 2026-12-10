// Supabase calls for the avatar feature.
import { getSupabaseClient } from "@/lib/supabase/client";
import type { Avatar, AvatarTier, Collection, CollectionUnlock } from "./catalog";

type AvatarRow = {
  id: string;
  name: string;
  class: string;
  tier: string;
  event: string | null;
  sort_order: number | null;
  collection_id?: string | null;
  tagline?: string | null;
};

export async function fetchAvatars(): Promise<Avatar[]> {
  const supabase = getSupabaseClient();
  if (!supabase) return [];
  let res = await supabase
    .from("avatars")
    .select("id,name,class,tier,event,sort_order,collection_id,tagline")
    .order("sort_order");
  // Older database without collections: fall back to the original columns.
  if (res.error) {
    res = (await supabase
      .from("avatars")
      .select("id,name,class,tier,event,sort_order")
      .order("sort_order")) as typeof res;
  }
  if (res.error || !res.data) return [];
  return (res.data as AvatarRow[]).map((r) => ({
    id: r.id,
    name: r.name,
    klass: r.class,
    tier: r.tier as AvatarTier,
    event: r.event ?? null,
    sortOrder: r.sort_order ?? 0,
    collectionId: r.collection_id ?? null,
    tagline: r.tagline ?? null,
  }));
}

export async function fetchCollections(): Promise<Collection[]> {
  const supabase = getSupabaseClient();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("collections")
    .select("id,name,family,unlock,ring_color,sort_order")
    .order("sort_order");
  if (error || !data) return [];
  return data.map((r) => ({
    id: r.id as string,
    name: r.name as string,
    family: r.family as string,
    unlock: r.unlock as CollectionUnlock,
    ringColor: (r.ring_color as string) ?? null,
    sortOrder: (r.sort_order as number) ?? 0,
  }));
}

/**
 * Which birdies this player can use, decided by the server. Returns null when
 * the server can't say (older database) so callers fall back to tiers + grants.
 */
export async function fetchMyAccess(): Promise<Map<string, boolean> | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("my_avatar_access");
  if (error || !Array.isArray(data)) return null;
  const m = new Map<string, boolean>();
  for (const r of data as { avatar_id: string; usable: boolean }[]) m.set(r.avatar_id, Boolean(r.usable));
  return m;
}

export interface MyAvatarState {
  avatarId: string | null;
  selectedAt: string | null;
}

export async function fetchMyAvatar(): Promise<MyAvatarState | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("my_avatar");
  if (error) return null;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return { avatarId: null, selectedAt: null };
  return {
    avatarId: (row.avatar_id as string) ?? null,
    selectedAt: (row.selected_at as string) ?? null,
  };
}

export async function fetchMyGrants(): Promise<string[]> {
  const supabase = getSupabaseClient();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("avatar_grants")
    .select("avatar_id");
  if (error || !data) return [];
  return data.map((r) => r.avatar_id as string);
}

export async function setMyAvatar(
  id: string
): Promise<{ ok: boolean; error?: string }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: "No connection" };
  const { error } = await supabase.rpc("set_my_avatar", { p_avatar_id: id });
  return error ? { ok: false, error: error.message } : { ok: true };
}
