// Avatar catalog types, tier styling, and asset path helpers.
// The catalog rows themselves come from the `avatars` table (see data.ts);
// this module holds the presentation metadata that lives in the client.

export type AvatarTier = "free" | "premium" | "legendary" | "seasonal" | "special";

export interface Avatar {
  id: string; // stable slug, e.g. "Eagle_Champion"
  name: string;
  klass: string;
  tier: AvatarTier;
  event: string | null;
  sortOrder: number;
  /** Which collection it belongs to (null on an old database). */
  collectionId: string | null;
  /** One-line personality shown on the card. */
  tagline: string | null;
}

export type CollectionUnlock =
  | "free"
  | "boss"
  | "legend"
  | "shop"
  | "earned"
  | "drop"
  | "season"
  | "grant";

export interface Collection {
  id: string;
  name: string;
  family: string;
  unlock: CollectionUnlock;
  ringColor: string | null;
  sortOrder: number;
}

/** The birdies a brand-new player picks from. */
export const STARTER_IDS = [
  "Duckling_Rookie",
  "Wren_Underdog",
  "Robin_Anchor",
  "Kingfisher_Sharpshooter",
  "Seagull_PartyAnimal",
  "Pigeon_TheMark",
];

/** How a locked birdie can be unlocked, in a few words. */
export function unlockLabel(unlock: CollectionUnlock | undefined): string {
  switch (unlock) {
    case "boss":
      return "Comes with Birdie Boss";
    case "legend":
      return "Comes with Birdie Legend";
    case "shop":
      return "In the Shop";
    case "earned":
      return "Earned by playing";
    case "drop":
      return "Limited drop";
    case "season":
      return "Season Pass reward";
    case "grant":
      return "Made for one player";
    default:
      return "Locked";
  }
}

export const TIER_META: Record<AvatarTier, { label: string; color: string }> = {
  free: { label: "Free", color: "#cd7f32" }, // bronze
  premium: { label: "Premium", color: "#c2ccd6" }, // silver
  legendary: { label: "Legendary", color: "#ffce42" }, // gold
  seasonal: { label: "Seasonal", color: "#e5484d" }, // christmas red
  special: { label: "Special Access", color: "#eaeff4" }, // platinum
};

export const XMAS = { red: "#e5484d", green: "#2f9e44" };

// Tabs (no "All"); Special Access is appended only when the user has access.
export const PUBLIC_TIER_TABS: AvatarTier[] = [
  "free",
  "premium",
  "legendary",
  "seasonal",
];

// Today every public tier is unlocked; special is grant-only. When premium
// launches, narrow this list and the server RPC enforces the rest.
export const UNLOCKED_PUBLIC_TIERS: AvatarTier[] = [
  "free",
  "premium",
  "legendary",
  "seasonal",
];

export const logoUrl = (id: string) => `/avatars/logos/${id}.webp`;
export const cardUrl = (id: string) => `/avatars/cards/${id}.webp`;

const TIER_ACCENT: Record<AvatarTier, string> = {
  free: "#2f6b3a",
  premium: "#4a6a8a",
  legendary: "#c9a227",
  seasonal: "#e5484d",
  special: "#3b82f6",
};

/** The line color on a birdie's card: its collection's ring, else its tier's. */
export function accentFor(a: Pick<Avatar, "collectionId" | "tier">, collections: Collection[]): string {
  const c = a.collectionId ? collections.find((x) => x.id === a.collectionId) : undefined;
  return c?.ringColor || TIER_ACCENT[a.tier] || "#2f6b3a";
}
