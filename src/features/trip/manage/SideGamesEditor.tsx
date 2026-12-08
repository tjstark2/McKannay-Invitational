"use client";

// Bonus games a round plays alongside its main game: individual net,
// Stableford, skins. Each one is a switch; turned on, it shows its handful of
// settings and exactly what players will read.

import type { SideGame } from "@/features/trip/scoring/engine";
import { sideGameAllowance } from "@/features/trip/scoring/engine";
import { SIDE_GAME_NAMES, sideGameSummary } from "@/features/trip/scoring/howItWorks";

const KINDS: { kind: SideGame["kind"]; line: string }[] = [
  { kind: "net", line: "Everyone ranked on their own net, whatever their match" },
  { kind: "stableford", line: "Points per hole from net score - great for mixed abilities" },
  { kind: "skins", line: "Win a hole outright, win a skin. Ties carry over" },
];

function fresh(kind: SideGame["kind"]): SideGame {
  return kind === "skins"
    ? { kind, allowancePct: sideGameAllowance(kind), points: "none", scope: "round", carryOver: true }
    : { kind, allowancePct: sideGameAllowance(kind), points: "top_half" };
}

export function SideGamesEditor({
  games,
  onChange,
  players,
  holeByHole,
  disabled,
  mainFormat,
}: {
  games: SideGame[];
  onChange: (next: SideGame[]) => void;
  /** How many play the round, for "top half (N)". */
  players: number;
  holeByHole: boolean;
  disabled?: boolean;
  /** The round's own game - a bonus of the same kind would just repeat it. */
  mainFormat?: string;
}) {
  if (!holeByHole) {
    return (
      <p className="rounded-lg bg-sky-50 px-2.5 py-1.5 text-[11.5px] font-bold text-sky-900">
        Bonus games (net, Stableford, skins) need hole-by-hole scoring (Pro).
      </p>
    );
  }
  const find = (k: SideGame["kind"]) => games.find((g) => g.kind === k) ?? null;
  const set = (k: SideGame["kind"], g: SideGame | null) => {
    const rest = games.filter((x) => x.kind !== k);
    onChange(g ? [...rest, g].sort((a, b) => KINDS.findIndex((x) => x.kind === a.kind) - KINDS.findIndex((x) => x.kind === b.kind)) : rest);
  };

  return (
    <div className="space-y-2">
      {KINDS.filter(({ kind }) => !((kind === "stableford" && mainFormat === "stableford") || (kind === "net" && mainFormat === "net_score"))).map(({ kind, line }) => {
        const g = find(kind);
        const on = Boolean(g);
        return (
          <div key={kind} className={`rounded-xl border-[1.5px] p-2.5 ${on ? "border-fairway-900/40 bg-white" : "border-sand-200 bg-white"}`}>
            <div className="flex items-center justify-between gap-2">
              <span>
                <span className="block text-[13px] font-black text-ink">+ {SIDE_GAME_NAMES[kind]}</span>
                <span className="block text-[11px] font-semibold text-slate-500">{line}</span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={on}
                aria-label={`Bonus ${SIDE_GAME_NAMES[kind]}`}
                disabled={disabled}
                onClick={() => set(kind, on ? null : fresh(kind))}
                className={`relative h-7 w-12 shrink-0 rounded-full transition disabled:opacity-50 ${on ? "bg-fairway-900" : "bg-slate-300"}`}
              >
                <span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition ${on ? "left-6" : "left-1"}`} />
              </button>
            </div>
            {g ? (
              <div className="mt-2 space-y-2">
                <div>
                  <p className="text-[10.5px] font-black uppercase text-slate-500">Handicaps</p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {[100, 95, 90, 85, 0].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        disabled={disabled}
                        onClick={() => set(kind, { ...g, allowancePct: pct })}
                        className={`rounded-lg border-[1.5px] px-2 py-1 text-[12px] font-black ${
                          g.allowancePct === pct ? "border-fairway-900 bg-fairway-900 text-white" : "border-sand-200 bg-white text-slate-600"
                        }`}
                      >
                        {pct === 0 ? "Off" : `${pct}%`}
                        {pct === sideGameAllowance(kind) ? " ★" : ""}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="text-[10.5px] font-black uppercase text-slate-500">Team points</p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {(kind === "skins"
                      ? ([
                          ["none", "None - bragging rights"],
                          ["per_skin", "1 per skin"],
                        ] as const)
                      : ([
                          ["top_half", `Top half (${Math.floor(players / 2)})`],
                          ["none", "None - bragging rights"],
                        ] as const)
                    ).map(([v, label]) => (
                      <button
                        key={v}
                        type="button"
                        disabled={disabled}
                        onClick={() => set(kind, { ...g, points: v })}
                        className={`rounded-lg border-[1.5px] px-2 py-1 text-[12px] font-black ${
                          g.points === v ? "border-fairway-900 bg-fairway-900 text-white" : "border-sand-200 bg-white text-slate-600"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                {kind === "skins" && g.points === "per_skin" ? (
                  <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11.5px] font-bold leading-4 text-amber-900">
                    Heads up: that&apos;s up to a point per hole{g.scope === "group" ? " in every tee time" : ""}{" "}- usually more than the round&apos;s matches. Most groups keep skins as bragging rights.
                  </p>
                ) : null}
                {kind === "skins" ? (
                  <div className="grid grid-cols-2 gap-1.5">
                    {(["round", "group"] as const).map((sc) => (
                      <button
                        key={sc}
                        type="button"
                        disabled={disabled}
                        onClick={() => set(kind, { ...g, scope: sc })}
                        className={`rounded-lg border-[1.5px] px-2 py-1.5 text-left ${
                          (g.scope ?? "round") === sc ? "border-fairway-900 bg-fairway-900 text-white" : "border-sand-200 bg-white text-slate-600"
                        }`}
                      >
                        <span className="block text-[12px] font-black">{sc === "round" ? "One pot" : "Pot per tee time"}</span>
                        <span className={`block text-[10.5px] font-semibold ${(g.scope ?? "round") === sc ? "text-white/80" : "text-slate-500"}`}>
                          {sc === "round" ? "Everyone against everyone" : "Only your group"}
                        </span>
                      </button>
                    ))}
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => set(kind, { ...g, carryOver: g.carryOver === false })}
                      className={`col-span-2 rounded-lg border-[1.5px] px-2 py-1.5 text-left text-[12px] font-black ${
                        g.carryOver !== false ? "border-fairway-900 bg-fairway-900 text-white" : "border-sand-200 bg-white text-slate-600"
                      }`}
                    >
                      {g.carryOver !== false ? "✓ Ties carry over to the next hole" : "Ties don't carry over - the skin is lost"}
                    </button>
                  </div>
                ) : null}
                <p className="rounded-lg bg-[#f7f6f1] px-2.5 py-1.5 text-[11.5px] leading-5 text-slate-700">{sideGameSummary(g, players)}</p>
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
