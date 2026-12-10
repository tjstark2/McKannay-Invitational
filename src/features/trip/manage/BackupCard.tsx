"use client";

// Manage > Basics: save a copy of the whole tournament to this device.

import { useState } from "react";
import { Download } from "lucide-react";
import { getSupabaseClient } from "@/lib/supabase/client";
import { buildTripBackup, saveBackupFile } from "@/features/trip/manage/tripBackup";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function BackupCard({ tripId, joinCode, canManage }: { tripId: string; joinCode: string; canManage: boolean }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!canManage) return null;

  async function run() {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setBusy(true);
    setNote(null);
    setError(null);
    try {
      const backup = await buildTripBackup(supabase, tripId, joinCode);
      const how = await saveBackupFile(backup);
      if (how === "cancelled") return;
      const scores = (backup.counts.hole_scores ?? 0) + (backup.counts.score_entries ?? 0);
      const time = new Date(backup.savedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
      setNote(
        `Saved at ${time} - ${plural(backup.counts.rounds ?? 0, "round")}, ${plural(backup.counts.players ?? 0, "player")}, ${plural(scores, "score")}.` +
          (how === "shared" ? " Pick Save to Files (or email it to yourself) to keep it." : "")
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't make the backup.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 rounded-2xl border border-line bg-white p-3">
      <p className="text-xs font-black uppercase tracking-wide text-slate-500">Backup</p>
      <p className="mt-1 text-[13px] leading-5 text-slate-600">
        Saves every score, match, setting and chat message to a file on this device. Do it each night of the
        trip - if anything gets deleted by mistake, it can be put back from the file.
      </p>
      <button
        type="button"
        onClick={run}
        disabled={busy}
        className="mt-2 flex w-full items-center justify-center gap-2 rounded-2xl bg-fairway-900 px-4 py-3 font-black text-white disabled:opacity-60"
      >
        <Download className="h-4 w-4" />
        {busy ? "Saving…" : "Download a backup"}
      </button>
      {note ? <p className="mt-2 text-[12px] font-bold text-emerald-700">{note}</p> : null}
      {error ? <p className="mt-2 text-[12px] font-bold text-red-600">{error}</p> : null}
    </div>
  );
}
