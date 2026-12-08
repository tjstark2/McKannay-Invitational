import { displayTime } from "@/lib/time";
import { PlayerAvatar } from "@/features/avatar/PlayerAvatar";
import { ChevronRight } from "lucide-react";
import { formatRoundFormat } from "@/lib/format";
import { Card } from "@/components/ui/Card";
import { Pill } from "@/components/ui/Pill";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { useTripState } from "@/features/trip/state/TripStateContext";
import { useViewer } from "@/features/trip/state/ViewerContext";
import { roundLifecycle, lifecycleLabel } from "@/features/trip/roundLifecycle";
import { RoundLifecycleButton } from "@/features/trip/components/RoundLifecycleButton";
import type { Screen } from "@/types";
import { CourseBackground } from "@/features/trip/components/CourseBackground";
import { RoundAwardsButtons } from "@/features/voting/RoundAwardsButtons";

export function ScheduleScreen({
  setActiveScreen,
  setSelectedCourseId
}: {
  setActiveScreen: (screen: Screen) => void;
  setSelectedCourseId: (courseId: string) => void;
}) {
  const { courses, players, rounds } = useTripState();
  const { canManage } = useViewer();

  const getPlayerName = (playerId: string) =>
    players.find((player) => player.id === playerId)?.name ?? playerId;

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <SectionHeader title="Schedule" subtitle="Rounds, tee times, arrivals, and course setup." />
        <img
          src="/brand/schedule-birdy.png"
          alt=""
          aria-hidden="true"
          className="pointer-events-none -mt-1 h-24 w-auto shrink-0 drop-shadow-[0_10px_14px_rgba(11,36,24,0.35)]"
        />
      </div>

      {rounds.length === 0 ? (
        <EmptyState
          img="/brand/no-tee-times.png"
          title="No Tee Times Yet"
          message="Once an organizer adds rounds and tee times, your schedule shows up here."
        />
      ) : null}

      {rounds.map((round) => {
        const course = courses.find((item) => item.id === round.courseId) ?? courses[0];
        const life = roundLifecycle(round);
        const lifeTone =
          life === "live"
            ? "bg-mint/20 text-green"
            : life === "finished"
            ? "bg-accent/20 text-[#a07a06]"
            : "bg-slate-100 text-slate-500";

        return (
          <Card key={round.id} className="overflow-hidden">
            <button
              onClick={() => {
                setSelectedCourseId(course.id);
                setActiveScreen("courseDetail");
              }}
              className="block w-full text-left"
            >
              <div className="relative">
                <div className="h-36 w-full overflow-hidden">
                  <CourseBackground value={course.imageUrl} alt={course.name} />
                </div>
                <div className="absolute right-3 top-3 rounded-full bg-white/90 p-2 shadow-sm">
                  <ChevronRight className="h-5 w-5 text-slate-600" />
                </div>
              </div>
            </button>

            <div className="p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                    {round.dateLabel}
                    {/* "Be there" only for a round still to play, and only with a time - it read "BE THERE" with nothing after it, and on finished rounds. */}
                    {!round.finishedAt && round.arrivalTime ? ` · Be there ${displayTime(round.arrivalTime)}` : ""}
                  </p>
                  <h2 className="mt-1 text-lg font-black">{course.name}</h2>
                  <p className="text-sm text-slate-500">{course.location}</p>
                  {course.address ? (
                    <a
                      href={`https://maps.google.com/?q=${encodeURIComponent(course.address)}`}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="mt-0.5 inline-block text-[13px] font-bold text-fairway-900 underline"
                    >
                      {course.address}
                    </a>
                  ) : null}
                </div>
                <ChevronRight className="mt-1 h-5 w-5 shrink-0 text-slate-300" />
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-2.5 py-1 text-[11px] font-black uppercase tracking-wide ${lifeTone}`}>
                  {lifecycleLabel[life]}
                </span>
                <Pill tone="green">{round.pointsAvailable} {round.pointsAvailable === 1 ? "pt" : "pts"}</Pill>
                <Pill tone="blue">{formatRoundFormat(round.format)}</Pill>
                <Pill tone="purple">{round.tee?.rating ?? course.rating}/{round.tee?.slope ?? course.slope}</Pill>
                <Pill tone="purple">
                  {round.tee?.name ?? course.teeName}
                  {(round.tee ? round.tee.yardage : course.yardage) != null
                    ? ` · ${(round.tee ? round.tee.yardage : course.yardage)!.toLocaleString()} yds`
                    : ""}
                </Pill>
              </div>

              {canManage ? (
                <div className="mt-3">
                  <RoundLifecycleButton round={round} />
                </div>
              ) : null}

              {life === "finished" ? <RoundAwardsButtons round={round} /> : null}

              <div className="mt-4 space-y-2">
                {round.teeTimes.map((tee, index) => (
                  <div key={tee.id} className="rounded-xl bg-[#f3efe6] p-3 text-sm">
                    <div className="flex items-center justify-between">
                      <p className="font-black">Tee Time {index + 1}</p>
                      <p className="font-bold text-fairway-900">{displayTime(tee.time)}</p>
                    </div>
                    <div className="mt-2 flex flex-col gap-1 text-slate-600">
                      {tee.players.map((pid) => {
                        const p = players.find((x) => x.id === pid);
                        return (
                          <span key={pid} className="flex items-center gap-1.5">
                            <PlayerAvatar
                              avatarId={p?.avatarId}
                              emoji={p?.avatarEmoji}
                              name={p?.name ?? pid}
                              size={18}
                              playerId={pid}
                            />
                            <span>{p?.name ?? pid}</span>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
