"use client";

// The Trip tab: everything you'd want to look up, in one place.
//
// The first redesign cut too much - it optimised for standing on a tee and
// deleted the browsing people do at dinner or the morning of: everyone's
// groups, the rosters, the field, the rules. That all lives here now instead
// of being spread across Pecking Order sub-tabs and a Locker nobody opened.

import { useState } from "react";
import { ScheduleScreen } from "@/features/trip/screens/ScheduleScreen";
import { TeamsScreen } from "@/features/trip/screens/TeamsScreen";
import { PlayersScreen } from "@/features/trip/screens/PlayersScreen";
import { useViewer } from "@/features/trip/state/ViewerContext";
import { useTripState } from "@/features/trip/state/TripStateContext";
import { useRouter } from "next/navigation";
import { RulesScreen } from "@/features/trip/screens/RulesScreen";
import type { Screen, TeamId } from "@/types";

type Section = "schedule" | "teams" | "players" | "rules";

const SECTIONS: { id: Section; label: string }[] = [
  { id: "schedule", label: "Schedule" },
  { id: "teams", label: "Teams" },
  { id: "players", label: "Players" },
  { id: "rules", label: "Rules" },
];

export function TripScreen({
  initial = "schedule",
  setActiveScreen,
  setSelectedCourseId,
  setSelectedTeamId,
  setSelectedPlayerId,
}: {
  initial?: Section;
  setActiveScreen: (screen: Screen) => void;
  setSelectedCourseId: (id: string) => void;
  setSelectedTeamId: (id: TeamId) => void;
  setSelectedPlayerId: (id: string) => void;
}) {
  const [section, setSection] = useState<Section>(initial);
  const { canManage } = useViewer();
  const { trip } = useTripState();
  const router = useRouter();

  return (
    <div className="space-y-4">
      {/* The way into Manage from inside a tournament. It lived on the old
          Locker screen, and was lost when Locker folded into this tab - so an
          organizer had to back out to Home to change anything. */}
      {canManage ? (
        <button
          type="button"
          onClick={() => router.push(`/manage/${trip.joinCode}`)}
          className="flex w-full items-center justify-between rounded-2xl border border-accent/40 bg-accent/10 px-4 py-3.5 text-left"
        >
          <span>
            <span className="block font-black text-ink">Manage My Tournament</span>
            <span className="block text-xs text-slate-600">Players, teams, courses, rounds and Pro settings</span>
          </span>
          <span className="text-lg font-black text-fairway-900">›</span>
        </button>
      ) : null}
      <div className="grid grid-cols-4 gap-1.5 rounded-2xl border border-line bg-white p-1" role="tablist">
        {SECTIONS.map((s) => (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={section === s.id}
            onClick={() => setSection(s.id)}
            className={`rounded-xl px-2 py-2 text-[13px] font-extrabold transition ${
              section === s.id ? "bg-fairway-900 text-white" : "text-slate-500"
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      {section === "schedule" ? (
        <ScheduleScreen setActiveScreen={setActiveScreen} setSelectedCourseId={setSelectedCourseId} />
      ) : null}
      {section === "teams" ? (
        <TeamsScreen setActiveScreen={setActiveScreen} setSelectedTeamId={setSelectedTeamId} />
      ) : null}
      {section === "players" ? (
        <PlayersScreen setActiveScreen={setActiveScreen} setSelectedPlayerId={setSelectedPlayerId} />
      ) : null}
      {section === "rules" ? <RulesScreen /> : null}
    </div>
  );
}
