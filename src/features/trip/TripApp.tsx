"use client";

import { useEffect, useRef, useState } from "react";
import { RoundTodayBanner } from "@/features/trip/components/RoundTodayBanner";
import { PostRoundGate } from "@/features/voting/PostRoundGate";
import { WrappedBanner } from "@/features/voting/WrappedBanner";
import { AddScoreScreen } from "@/features/trip/screens/AddScoreScreen";
import { TourHost, startSpotlightTour, buildMemberSpotlight, buildAdminSpotlight } from "@/features/trip/tour/spotlight";
import { TripHowItWorksHost, markTripHowSeen } from "@/features/trip/guide/TripHowItWorks";
import { whenOverlaysClear } from "@/features/trip/tour/overlayState";
import { MomentTakeover } from "@/features/trip/components/MomentTakeover";
import { ChampionTakeover } from "@/features/trip/components/ChampionTakeover";
import { BottomNav } from "@/features/trip/components/BottomNav";
import { Sheet } from "@/features/trip/components/Sheet";
import { FirstVisitHint } from "@/features/trip/components/FirstVisitHint";
import { RoundHome } from "@/features/trip/screens/RoundHome";
import { LiveRoundProvider } from "@/features/trip/scoring/useLiveRound";
import { liveRound } from "@/features/trip/scoring/roundPhase";
import { StandingsScreen } from "@/features/trip/screens/StandingsScreen";
import { TripScreen } from "@/features/trip/screens/TripScreen";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { CourseDetailScreen } from "@/features/trip/screens/CourseDetailScreen";
import { ClubhouseScreen } from "@/features/trip/screens/ClubhouseScreen";
import type { ClubhouseTab } from "@/features/trip/screens/ClubhouseScreen";
import { LeaderboardScreen } from "@/features/trip/screens/LeaderboardScreen";
import { MatchCenterScreen } from "@/features/trip/screens/MatchCenterScreen";
import { MatchDetailScreen } from "@/features/trip/screens/MatchDetailScreen";
import { MoreScreen } from "@/features/trip/screens/MoreScreen";
import { OverviewScreen } from "@/features/trip/screens/OverviewScreen";
import { PlayerProfileScreen } from "@/features/trip/screens/PlayerProfileScreen";
import { PlayersScreen } from "@/features/trip/screens/PlayersScreen";
import { RulesScreen } from "@/features/trip/screens/RulesScreen";
import { ScheduleScreen } from "@/features/trip/screens/ScheduleScreen";
import { ScoreboardScreen } from "@/features/trip/screens/ScoreboardScreen";
import { TeamDetailScreen } from "@/features/trip/screens/TeamDetailScreen";
import { TeamsScreen } from "@/features/trip/screens/TeamsScreen";
import { TopHero } from "@/features/trip/components/TopHero";
import { AccountMenu } from "@/features/account/AccountMenu";
import { EntryGate } from "@/features/trip/components/EntryGate";
import {
  TripStateProvider,
  useTripState,
} from "@/features/trip/state/TripStateContext";
import {
  ViewerProvider,
  useViewer,
} from "@/features/trip/state/ViewerContext";
import { SnowmenProvider } from "@/features/trip/state/SnowmenContext";
import { useAuth } from "@/features/auth/AuthContext";
import { getSupabaseClient } from "@/lib/supabase/client";
import {
  loadUnreadCounts,
  messageTab,
  type ClubhouseUnread,
} from "@/lib/supabase/clubhouse";
import type { Screen, TeamId } from "@/types";

type TournamentTab =
  | "scoreboard"
  | "matchCenter"
  | "schedule"
  | "leaderboard"
  | "teams"
  | "players";

function TripAppInner() {
  const { trip, players, courses, matches, teams, rounds, loading, error, resetState } =
    useTripState();
  const { canManage, isOwner } = useViewer();
  const { user } = useAuth();

  const [activeScreen, setActiveScreen] = useState<Screen>("overview");
  const [screenStack, setScreenStack] = useState<Screen[]>([]);
  const [selectedPlayerId, setSelectedPlayerId] = useState(players[0]?.id ?? "");
  const [selectedCourseId, setSelectedCourseId] = useState(courses[0]?.id ?? "");
  const [selectedTeamId, setSelectedTeamId] = useState<TeamId>("A");
  const [selectedMatchId, setSelectedMatchId] = useState(matches[0]?.id ?? "");
  // Owners get the cross-route spotlight tour (started from create). Admins get
  // an admin-flavored spotlight; everyone else gets the player walkthrough. Once
  // per person per tournament.
  useEffect(() => {
    if (loading || !trip?.id || isOwner) return;
    try {
      // v4: the four-tab layout. Everyone sees the new tour once.
      const key = `tb_tour_v4_${trip.id}_member`;
      if (!localStorage.getItem(key)) {
        // Wait for anything covering the screen (post-round awards, voting
        // reveal) before spotlighting, and only mark it shown once it starts.
        // Give the cards that load on open (missed eagles, a vote sheet, the
        // champions) a moment to claim the screen first, then wait for them.
        let stop: () => void = () => {};
        const t = setTimeout(() => {
          stop = whenOverlaysClear(() => {
            localStorage.setItem(key, "1");
            startSpotlightTour(
              canManage
                ? buildAdminSpotlight(trip.joinCode, Boolean(trip.isPro))
                : buildMemberSpotlight(trip.joinCode, Boolean(trip.isPro))
            );
          });
        }, 1500);
        return () => {
          clearTimeout(t);
          stop();
        };
      }
    } catch {
      /* storage unavailable */
    }
  }, [loading, trip?.id, isOwner, canManage]);

  // "Replay the tour" from Trip > Rules.
  useEffect(() => {
    if (!trip?.joinCode) return;
    const h = () =>
      startSpotlightTour(
        canManage
          ? buildAdminSpotlight(trip.joinCode, Boolean(trip.isPro))
          : buildMemberSpotlight(trip.joinCode, Boolean(trip.isPro))
      );
    window.addEventListener("tb-replay-tour", h);
    return () => window.removeEventListener("tb-replay-tour", h);
  }, [trip?.joinCode, trip?.isPro, canManage]);

  // The spotlight tour can switch the in-app screen (e.g. Admin) and the
  // tournament sub-tab (Schedule / Leaders / ...).
  useEffect(() => {
    const onScreen = (e: Event) => {
      const d = (e as CustomEvent).detail;
      if (typeof d === "string") setActiveScreen(d as Screen);
    };
    const onTab = (e: Event) => {
      const d = (e as CustomEvent).detail;
      if (typeof d === "string") {
        setActiveScreen("tournament" as Screen);
        setTournamentTab(d as TournamentTab);
      }
    };
    window.addEventListener("tb-tour-appscreen", onScreen);
    window.addEventListener("tb-tour-tourneytab", onTab);
    return () => {
      window.removeEventListener("tb-tour-appscreen", onScreen);
      window.removeEventListener("tb-tour-tourneytab", onTab);
    };
  }, []);
  const [tournamentTab, setTournamentTab] =
    useState<TournamentTab>("scoreboard");
  // Detail opens as a sheet over the current screen rather than a new screen,
  // so you always land back exactly where you were.
  const [sheet, setSheet] = useState<"player" | "match" | null>(null);
  const [tripSection, setTripSection] = useState<"schedule" | "teams" | "players" | "rules">("schedule");
  // The round being played right now, if any. While one is live, Home IS the
  // round - score entry, your match, the standings - instead of a separate tab.
  const activeRound = liveRound(rounds);
  // Arriving mid-round on a hole-by-hole trip, the round's own How it works
  // is the one that matters - don't stack the tournament rundown on top.
  const midRound = Boolean(activeRound?.holeByHole);
  useEffect(() => {
    if (midRound && trip?.id) markTripHowSeen(trip.id);
  }, [midRound, trip?.id]);
  const [clubhouseTab, setClubhouseTab] = useState<ClubhouseTab>("feed");
  const [unread, setUnread] = useState<ClubhouseUnread>({ photos: 0, chat: 0, feed: 0 });
  const [activityBanner, setActivityBanner] = useState<
    "photo" | "message" | "comment" | "feed_comment" | null
  >(null);
  const bannerTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Keep the latest screen/tab visible to the realtime closure without
  // re-subscribing on every change.
  const activeScreenRef = useRef(activeScreen);
  const clubhouseTabRef = useRef(clubhouseTab);
  useEffect(() => {
    activeScreenRef.current = activeScreen;
  }, [activeScreen]);
  useEffect(() => {
    clubhouseTabRef.current = clubhouseTab;
  }, [clubhouseTab]);
  useEffect(() => {
    if (activeScreen === "clubhouse") setActivityBanner(null);
  }, [activeScreen]);

  const tripId = trip?.id;
  const userId = user?.id;

  // Initial unread counts + a trip-level subscription that keeps the
  // Clubhouse badge live as photos and messages arrive from other people.
  useEffect(() => {
    if (!tripId || !userId) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    let active = true;

    loadUnreadCounts(supabase, tripId, userId)
      .then((counts) => {
        if (active) setUnread(counts);
      })
      .catch(() => {});

    const viewing = (tab: ClubhouseTab) =>
      activeScreenRef.current === "clubhouse" && clubhouseTabRef.current === tab;

    const bump = (
      tab: ClubhouseTab,
      fromUser: string,
      kind: "photo" | "message" | "comment" | "feed_comment" | "moment"
    ) => {
      if (fromUser === userId) return; // don't count your own
      if (viewing(tab)) return; // they're looking at it; the tab marks it read
      setUnread((u) => ({ ...u, [tab]: (u[tab] ?? 0) + 1 }));
      // Automatic moments only tick the badge: a banner on every birdie
      // would nag the people trying to play.
      if (activeScreenRef.current !== "clubhouse" && kind !== "moment") {
        setActivityBanner(kind);
        if (bannerTimeoutRef.current) clearTimeout(bannerTimeoutRef.current);
        bannerTimeoutRef.current = setTimeout(
          () => setActivityBanner(null),
          5000
        );
      }
    };

    const channel = supabase
      .channel(`trip-clubhouse-unread-${tripId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "trip_photos",
          filter: `trip_id=eq.${tripId}`,
        },
        (payload) =>
          bump("photos", (payload.new as { user_id: string }).user_id, "photo")
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "trip_messages",
          filter: `trip_id=eq.${tripId}`,
        },
        (payload) => {
          const row = payload.new as { user_id: string; kind?: string | null; parent_id?: string | null };
          const tab = messageTab(row);
          bump(tab, row.user_id, tab === "feed" ? (row.parent_id ? "feed_comment" : "moment") : "message");
        }
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "trip_photo_comments",
          filter: `trip_id=eq.${tripId}`,
        },
        (payload) =>
          bump(
            "photos",
            (payload.new as { user_id: string }).user_id,
            "comment"
          )
      )
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [tripId, userId]);

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-white px-6 text-center text-slate-900">
        <img
          src="/brand/loading-birdie.png"
          alt=""
          aria-hidden="true"
          className="h-44 w-auto animate-[tb-walk_0.7s_ease-in-out_infinite]"
        />
        <p className="font-anton text-2xl tracking-tight text-ink">
          Teeing things up…
        </p>
        <div className="flex gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-fairway-900 animate-[tb-dot_0.9s_ease-in-out_infinite]" />
          <span className="h-2.5 w-2.5 rounded-full bg-fairway-900 animate-[tb-dot_0.9s_ease-in-out_0.15s_infinite]" />
          <span className="h-2.5 w-2.5 rounded-full bg-fairway-900 animate-[tb-dot_0.9s_ease-in-out_0.3s_infinite]" />
          <span className="h-2.5 w-2.5 rounded-full bg-fairway-900/40 animate-[tb-dot_0.9s_ease-in-out_0.45s_infinite]" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f7f6f1] px-5 text-slate-900">
        <div className="w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-phone">
          <p className="text-3xl">⚠️</p>
          <p className="mt-3 font-black">Couldn&apos;t load the tournament</p>
          <p className="mt-1 text-sm text-slate-500">{error}</p>
          <button
            onClick={() => resetState()}
            className="mt-4 w-full rounded-xl bg-fairway-900 px-4 py-3 font-black text-white"
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  // Screens you drill INTO. They get a Back bar so a quick link from the
  // Locker doesn't dump you back at the top level.
  const DRILL_IN: Screen[] = [
    "rules",
    "courseDetail",
    "playerProfile",
    "teamDetail",
    "matchDetail",
    "addScore",
    "admin",
  ];

  function goBack() {
    setScreenStack((prev) => {
      const next = prev.slice();
      const to = next.pop();
      setActiveScreen(to ?? "more");
      return next;
    });
  }

  function goToScreen(screen: Screen) {
    // Player and match detail are sheets now, not screens. Every existing
    // "open this player" in the app routes here, so all of them become sheets
    // without touching the screens that call them.
    if (screen === "playerProfile") {
      setSheet("player");
      return;
    }
    if (screen === "matchDetail") {
      setSheet("match");
      return;
    }
    setSheet(null);

    // Scoring lives on the Round home while a round is live.
    if (screen === "addScore" && activeRound) {
      setScreenStack([]);
      setActiveScreen("overview");
      return;
    }

    // Competition -> Standings.
    if (screen === "scoreboard" || screen === "matchCenter" || screen === "leaderboard") {
      setScreenStack([]);
      setTournamentTab(screen);
      setActiveScreen("tournament");
      return;
    }

    // Reference -> Trip. Locker ("more") dissolved into it.
    if (screen === "schedule" || screen === "teams" || screen === "players" || screen === "rules" || screen === "more") {
      setScreenStack([]);
      setTripSection(screen === "more" ? "rules" : screen);
      setActiveScreen("trip");
      return;
    }

    if (DRILL_IN.includes(screen) && screen !== activeScreen) {
      setScreenStack((prev) => [...prev, activeScreen]);
    } else if (!DRILL_IN.includes(screen)) {
      setScreenStack([]);
    }
    setActiveScreen(screen);
  }

  const showTournamentShell = activeScreen === "tournament";

  return (
    <SnowmenProvider tripId={trip.id}>
    <LiveRoundProvider>
    <div className="min-h-screen bg-[#f7f6f1] text-slate-900">
      <div className="relative mx-auto min-h-screen max-w-md bg-[#f7f6f1] pb-28 shadow-phone">
        <div className="absolute right-4 top-4 z-[70]">
          <AccountMenu tone="onPhoto" />
        </div>
        <TopHero activeScreen={activeScreen} setActiveScreen={goToScreen} />
        <RoundTodayBanner />
        <WrappedBanner />
        <ChampionTakeover />
        <PostRoundGate />
        <MomentTakeover />
        <TourHost />
        <TripHowItWorksHost autoOpen={!midRound} />

        {DRILL_IN.includes(activeScreen) ? (
          <div className="px-5 pt-4">
            <button
              type="button"
              onClick={goBack}
              className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1.5 text-sm font-black text-slate-600 shadow-sm"
            >
              ‹ Back
            </button>
          </div>
        ) : null}

        <main className="px-5 py-6">
          {/* Taught one screen at a time, the first time you arrive. */}
          {activeScreen === "overview" && activeRound ? (
            <FirstVisitHint
              id="round"
              title="This is your round"
              body={
                activeRound.holeByHole
                  ? "Your match is at the top. Below it, tap a number for everyone in your group - when the last one's in, the hole saves and moves on by itself. If it asks whose score or drive counts, pick and tap Save. A dot means that player gets a stroke on the hole."
                  : "Your match is at the top. After the round, enter your gross total below - the app takes off your strokes and settles the match."
              }
            />
          ) : null}
          {activeScreen === "tournament" ? (
            <FirstVisitHint
              id="standings"
              title="Who's winning"
              body="Team score first, then everyone's net score, then every match. It updates as scores go in."
            />
          ) : null}
          {activeScreen === "trip" ? (
            <FirstVisitHint
              id="trip"
              title="Everything about the trip"
              body="Tee times and groups, the teams, the players and the rules. Tap any name to see their card."
            />
          ) : null}
          {activeScreen === "clubhouse" ? (
            <FirstVisitHint
              id="clubhouse"
              title="The Clubhouse"
              body="The feed shows big moments as they happen - comment on them. Chat is for talking, photos for photos."
            />
          ) : null}

          {activeScreen === "overview" ? (
            activeRound ? (
              <RoundHome
                round={activeRound}
                onOpenMatch={(id) => {
                  setSelectedMatchId(id);
                  setSheet("match");
                }}
                onOpenPlayer={(id) => {
                  setSelectedPlayerId(id);
                  setSheet("player");
                }}
              />
            ) : (
              <>
                <OverviewScreen setActiveScreen={goToScreen} />
                {/* Locker used to be the only way back into a scorecard once a
                    round had closed - which is how an organizer fixes a card.
                    With Locker gone it lives here, between rounds. */}
                {rounds.some((r) => r.startedAt) ? (
                  <button
                    type="button"
                    onClick={() => goToScreen("addScore")}
                    className="mt-4 w-full rounded-2xl border border-line bg-white px-4 py-3 text-left text-[14px] font-black text-fairway-900"
                  >
                    {canManage ? "View or fix a scorecard" : "View your scorecards"}
                  </button>
                ) : null}
              </>
            )
          ) : null}

          {activeScreen === "trip" ? (
            <TripScreen
              key={tripSection}
              initial={tripSection}
              setActiveScreen={goToScreen}
              setSelectedCourseId={setSelectedCourseId}
              setSelectedTeamId={setSelectedTeamId}
              setSelectedPlayerId={setSelectedPlayerId}
            />
          ) : null}

          {showTournamentShell ? (
            <StandingsScreen setActiveScreen={goToScreen} setSelectedMatchId={setSelectedMatchId} />
          ) : null}

          {activeScreen === "addScore" ? <AddScoreScreen /> : null}

          <Sheet open={sheet === "player"} onClose={() => setSheet(null)} label="Player">
            <PlayerProfileScreen playerId={selectedPlayerId} setActiveScreen={goToScreen} />
          </Sheet>

          {activeScreen === "teamDetail" ? (
            <TeamDetailScreen
              teamId={selectedTeamId}
              setActiveScreen={goToScreen}
              setSelectedPlayerId={setSelectedPlayerId}
            />
          ) : null}

          <Sheet open={sheet === "match"} onClose={() => setSheet(null)} label="Match">
            <MatchDetailScreen matchId={selectedMatchId} setActiveScreen={goToScreen} />
          </Sheet>

          {activeScreen === "rules" ? <RulesScreen /> : null}

          {activeScreen === "admin" ? (
            <div className="rounded-2xl border border-sand-100 bg-white p-8 text-center">
              <p className="text-3xl">🛠️</p>
              <p className="mt-3 font-black text-ink">Setup moved</p>
              <p className="mt-1 text-sm text-slate-500">
                Everything for setting up the tournament now lives in Manage My Tournament.
              </p>
            </div>
          ) : null}

          {activeScreen === "more" ? (
            <MoreScreen setActiveScreen={goToScreen} />
          ) : null}

          {activeScreen === "clubhouse" ? (
            <ClubhouseScreen
              tab={clubhouseTab}
              onTabChange={setClubhouseTab}
              unread={unread}
              onRead={(t) => setUnread((u) => ({ ...u, [t]: 0 }))}
            />
          ) : null}

          {activeScreen === "courseDetail" ? (
            <CourseDetailScreen
              courseId={selectedCourseId}
              setActiveScreen={goToScreen}
            />
          ) : null}
        </main>

        {activityBanner ? (
          <button
            onClick={() => {
              setClubhouseTab(
                activityBanner === "message" ? "chat" : activityBanner === "feed_comment" ? "feed" : "photos"
              );
              goToScreen("clubhouse");
            }}
            className="fixed inset-x-0 bottom-[104px] z-40 mx-auto flex w-fit max-w-[92%] items-center gap-2 rounded-full border border-line bg-white px-4 py-2.5 text-sm font-extrabold text-ink shadow-[0_16px_34px_-16px_rgba(11,36,24,.7)]"
          >
            <span className="flex h-6 w-6 items-center justify-center overflow-hidden rounded-full">
              <img
                src="/brand/clubhouse.png"
                alt=""
                className="h-full w-full object-contain"
              />
            </span>
            {activityBanner === "photo"
              ? "New photo in the Clubhouse"
              : activityBanner === "comment" || activityBanner === "feed_comment"
                ? "New comment in the Clubhouse"
                : "New message in the Clubhouse"}
            <span className="ml-1 rounded-full bg-fairway-900 px-2 py-0.5 text-xs font-black text-white">
              View
            </span>
          </button>
        ) : null}

        <BottomNav
          activeScreen={activeScreen}
          setActiveScreen={goToScreen}
          clubhouseUnread={unread.photos + unread.chat + unread.feed}
          roundLive={Boolean(activeRound)}
        />
      </div>
    </div>
    </LiveRoundProvider>
    </SnowmenProvider>
  );
}

export function TripApp() {
  return (
    <TripStateProvider>
      <EntryGate>
        <TripAppInner />
      </EntryGate>
    </TripStateProvider>
  );
}

/** Trip app reached by a shareable URL like /t/MCK2026 - loads that code. */
export function TripView({
  code,
  canManage = false,
  isOwner = false,
}: {
  code: string;
  canManage?: boolean;
  isOwner?: boolean;
}) {
  return (
    <ViewerProvider value={{ canManage, isOwner }}>
      <TripStateProvider initialJoinCode={code}>
        <EntryGate>
          <TripAppInner />
        </EntryGate>
      </TripStateProvider>
    </ViewerProvider>
  );
}