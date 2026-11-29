"use client";

// Some scorecards rank the holes differently from one set of tees to another
// (often the forward tees). When they do, strokes must land by THAT tee's
// stroke index, or a player gets a stroke on the wrong hole.

import { useState } from "react";
import { getSupabaseClient } from "@/lib/supabase/client";
import { checkStrokeIndex, saveTeeStrokeIndex, type CourseTee } from "@/lib/supabase/courseHoles";

export function TeeStrokeIndex({
  tee,
  mainSi,
  onSaved,
}: {
  tee: CourseTee;
  /** The main card's stroke index for holes 1-18 (blank where not entered). */
  mainSi: (number | null)[];
  onSaved: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [vals, setVals] = useState<string[]>(() => (tee.strokeIndex ?? mainSi).map((v) => (v ? String(v) : "")));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const own = Boolean(tee.strokeIndex);

  async function save(values: number[] | null) {
    const sb = getSupabaseClient();
    if (!sb) return;
    if (values) {
      const problem = checkStrokeIndex(values);
      if (problem) return setError(problem);
    }
    setBusy(true);
    const res = await saveTeeStrokeIndex(sb, tee.id, values);
    setBusy(false);
    if (!res.ok) return setError(res.error ?? "Couldn't save.");
    setError(null);
    setOpen(false);
    onSaved();
  }

  return (
    <div className="px-3 pb-2">
      <button
        type="button"
        onClick={() => {
          // Start from what's saved now (the main card may have loaded since).
          if (!open) setVals((tee.strokeIndex ?? mainSi).map((v) => (v ? String(v) : "")));
          setOpen(!open);
        }}
        className="text-[12px] font-black text-fairway-900">
        {own ? "✓ Own stroke index" : "Stroke index: same as the main card"} · {open ? "Hide" : "Change"}
      </button>
      {open ? (
        <div className="mt-2 rounded-xl bg-[#f7f6f1] p-2.5">
          <p className="text-[11.5px] leading-4 text-slate-600">
            Only change this if the scorecard ranks the holes differently for the {tee.name} tees. Strokes for anyone on these tees land by these numbers.
          </p>
          <div className="mt-2 grid grid-cols-6 gap-1">
            {vals.map((v, i) => (
              <label key={i} className="text-center">
                <span className="block text-[10px] font-black text-slate-400">{i + 1}</span>
                <input
                  inputMode="numeric"
                  aria-label={`Hole ${i + 1} stroke index`}
                  value={v}
                  onChange={(e) => setVals((x) => x.map((y, j) => (j === i ? e.target.value.replace(/[^0-9]/g, "").slice(0, 2) : y)))}
                  className="w-full rounded-md border-[1.5px] border-sand-200 px-1 py-1 text-center text-[13px] font-black"
                />
              </label>
            ))}
          </div>
          {error ? <p className="mt-1.5 text-[12px] font-bold text-red-700">{error}</p> : null}
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void save(vals.map((x) => Number(x)))}
              className="flex-1 rounded-xl bg-fairway-900 px-3 py-2 text-[13px] font-black text-white disabled:opacity-50"
            >
              Save for {tee.name}
            </button>
            {own ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void save(null)}
                className="rounded-xl border-[1.5px] border-sand-200 px-3 py-2 text-[12px] font-black text-slate-600"
              >
                Use the main card
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
