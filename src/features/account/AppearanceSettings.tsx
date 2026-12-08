"use client";

import { useEffect, useState } from "react";
import { getTheme, setTheme, type ThemeChoice } from "@/lib/theme";

const OPTIONS: [ThemeChoice, string, string][] = [
  ["light", "☀️", "Light"],
  ["dark", "🌙", "Dark"],
  ["system", "📱", "Match phone"],
];

/** Light / dark / match the phone. Saved on this device. */
export function AppearanceSettings() {
  const [choice, setChoice] = useState<ThemeChoice>("light");
  useEffect(() => setChoice(getTheme()), []);

  return (
    <div>
      <div className="flex gap-1.5" role="radiogroup" aria-label="Appearance">
        {OPTIONS.map(([value, icon, label]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={choice === value}
            onClick={() => {
              setChoice(value);
              setTheme(value);
            }}
            className={`flex-1 rounded-xl border-[1.5px] px-2 py-2.5 text-[13px] font-black ${
              choice === value ? "border-fairway-900 bg-fairway-900 text-white" : "border-sand-200 bg-white text-slate-500"
            }`}
          >
            <span className="mr-1">{icon}</span>
            {label}
          </button>
        ))}
      </div>
      <p className="mt-2 text-[12px] text-slate-500">Saved on this phone. The front page always stays light.</p>
    </div>
  );
}
