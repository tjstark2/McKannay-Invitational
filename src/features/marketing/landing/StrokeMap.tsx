"use client";

import { useState } from "react";

// Stroke index for each hole (1 = hardest). A typical card.
const SI = [7, 15, 3, 11, 1, 17, 5, 13, 9, 8, 16, 4, 12, 2, 18, 6, 14, 10];
const GAMES = [
  { key: "singles", label: "Singles", pct: 100 },
  { key: "bestball", label: "Best ball", pct: 90 },
] as const;

function strokeHoles(n: number) {
  // n strokes land on the n hardest holes; past 18 they go round again.
  return SI.map((si) => (n >= si ? 1 : 0) + (n - 18 >= si ? 1 : 0));
}

function sentence(name: string, n: number, holes: number[]) {
  if (n === 0) return `${name} ${name === "You" ? "play" : "plays"} off scratch here - no strokes.`;
  const list = holes.map((c, i) => (c ? i + 1 : 0)).filter(Boolean);
  return `${name} ${name === "You" ? "get" : "gets"} ${n}: holes ${list.join(", ")}.`;
}

/** Slide two handicaps, watch the strokes land - the same sentence the app prints on the round card. */
export function StrokeMap() {
  const [you, setYou] = useState(9);
  const [max, setMax] = useState(16);
  const [g, setG] = useState(0);
  const pct = GAMES[g].pct;

  const playYou = Math.round((you * pct) / 100);
  const playMax = Math.round((max * pct) / 100);
  const low = Math.min(playYou, playMax);
  const giveYou = playYou - low;
  const giveMax = playMax - low;
  const youHoles = strokeHoles(giveYou);
  const maxHoles = strokeHoles(giveMax);

  const sliders: { name: string; value: number; set: (n: number) => void; color: string }[] = [
    { name: "You", value: you, set: setYou, color: "accent-[#e5484d]" },
    { name: "Max H.", value: max, set: setMax, color: "accent-[#3b82f6]" },
  ];

  return (
    <div className="min-w-0 rounded-[22px] bg-white p-5 shadow-xl ring-1 ring-black/5 sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="font-anton text-2xl text-ink">Who gets what</p>
        <div className="flex rounded-full bg-[#f3efe6] p-1" role="radiogroup" aria-label="Game">
          {GAMES.map((x, n) => (
            <button
              key={x.key}
              type="button"
              role="radio"
              aria-checked={g === n}
              onClick={() => setG(n)}
              className={`rounded-full px-3.5 py-1.5 text-[13px] font-extrabold transition-colors ${g === n ? "bg-fairway-900 text-white" : "text-fairway-900"}`}
            >
              {x.label} {x.pct}%
            </button>
          ))}
        </div>
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        {sliders.map((s) => (
          <label key={s.name} className="block">
            <span className="flex items-baseline justify-between text-[14px] font-extrabold text-ink">
              {s.name}
              <span className="text-[13px] font-bold text-slate-500">
                course handicap <span className="font-anton text-xl text-ink">{s.value}</span>
              </span>
            </span>
            <input
              type="range"
              min={0}
              max={30}
              value={s.value}
              onChange={(e) => s.set(Number(e.target.value))}
              className={`mt-2 w-full ${s.color}`}
            />
          </label>
        ))}
      </div>

      <div className="mt-5 overflow-x-auto">
        <div className="grid min-w-[520px] grid-cols-[64px_repeat(18,minmax(0,1fr))] gap-[3px] text-center">
          <span className="text-left text-[11px] font-bold text-slate-400">Hole</span>
          {SI.map((_, i) => (
            <span key={i} className="text-[12px] font-extrabold text-ink">
              {i + 1}
            </span>
          ))}
          <span className="text-left text-[11px] font-bold text-slate-400">Hardest</span>
          {SI.map((si, i) => (
            <span key={i} className={`text-[10px] font-bold ${si <= 6 ? "text-accent-dark" : "text-slate-400"}`}>
              #{si}
            </span>
          ))}
          {[
            { name: "You", holes: youHoles, bg: "bg-team-north" },
            { name: "Max H.", holes: maxHoles, bg: "bg-team-south" },
          ].map((row) => (
            <div key={row.name} className="contents">
              <span className="self-center text-left text-[12px] font-extrabold text-ink">{row.name}</span>
              {row.holes.map((c, i) => (
                <span key={i} className={`flex h-8 items-center justify-center gap-[2px] rounded-md ${c ? "bg-[#f3efe6]" : "bg-slate-50"}`}>
                  {Array.from({ length: c }, (_, k) => (
                    <span key={k} className={`tb-motion h-2 w-2 rounded-full ${row.bg} [animation:tb-pop_.35s_ease-out]`} />
                  ))}
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>

      <div className="mt-5 rounded-2xl bg-[#f7f6f1] px-4 py-3 text-[14px] leading-6 text-slate-700">
        <p className="text-[12px] font-bold text-slate-500">
          Playing handicaps at {pct}%: you {playYou}, Max H. {playMax}. Strokes come off the lower player.
        </p>
        <p className="mt-1">{sentence("You", giveYou, youHoles)}</p>
        <p>{sentence("Max H.", giveMax, maxHoles)}</p>
      </div>
    </div>
  );
}
