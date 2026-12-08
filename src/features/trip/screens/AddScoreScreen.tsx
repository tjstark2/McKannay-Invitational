import { PlayerAvatar } from "@/features/avatar/PlayerAvatar";
import { useEffect, useState } from "react";
import { formatPlusMinus } from "@/lib/format";
import { frontNineNetScore, netScore, playerNetToPar } from "@/lib/scoring";
import { totalsProblem } from "@/lib/scoreChecks";
import { Card } from "@/components/ui/Card";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { useTripState } from "@/features/trip/state/TripStateContext";
import { useViewer } from "@/features/trip/state/ViewerContext";
import { useAuth } from "@/features/auth/AuthContext";
import { GroupedRoundEntry } from "@/features/trip/screens/GroupedRoundEntry";
import { roundLifecycle } from "@/features/trip/roundLifecycle";
import { RoundLifecycleButton } from "@/features/trip/components/RoundLifecycleButton";
import { HoleByHoleEntry } from "@/features/trip/screens/HoleByHoleEntry";
import { notify } from "@/lib/notify";
import { focusRound } from "@/features/trip/scoring/roundPhase";

type LastSavedScore = {
  playerName: string;
  roundTitle: string;
  frontNineScore?: number;
  grossScore?: number;
  savedType: "front" | "final";
};

export function AddScoreScreen() {
  const {
    trip,
    courses,
    players,
    rounds,
    scores,
    scoringSettings,
    currentRoundId,
    upsertScore,
  } = useTripState();
  const { canManage } = useViewer();
  const { user } = useAuth();

  // Members may only log for the player linked to their own account.
  const myPlayers = players.filter(
    (player) => player.accountId && player.accountId === user?.id
  );
  const selectablePlayers = canManage ? players : myPlayers;

  const ownPlayer = players.find(
    (player) => player.accountId && player.accountId === user?.id
  );
  const [roundId, setRoundId] = useState(focusRound(rounds, currentRoundId)?.id ?? "");
  const [playerId, setPlayerId] = useState(
    ownPlayer?.id || selectablePlayers[0]?.id || ""
  );
  // Inputs are "dirty" only once the user types. Until then we show whatever
  // is already saved, so the front nine appears automatically when you return.
  const [frontInput, setFrontInput] = useState("");
  const [grossInput, setGrossInput] = useState("");
  const [frontDirty, setFrontDirty] = useState(false);
  const [grossDirty, setGrossDirty] = useState(false);
  const [lastSavedScore, setLastSavedScore] = useState<LastSavedScore | null>(
    null
  );
  const [pendingConfirm, setPendingConfirm] = useState<string | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);

  // Keep the selected player valid if the list changes.
  useEffect(() => {
    if (
      selectablePlayers.length > 0 &&
      !selectablePlayers.some((player) => player.id === playerId)
    ) {
      setPlayerId(ownPlayer?.id ?? selectablePlayers[0].id);
    }
  }, [selectablePlayers, playerId, ownPlayer]);

  // When the round or player changes, drop any typed-over state so the fields
  // fall back to showing the saved values for the new selection.
  useEffect(() => {
    setFrontInput("");
    setGrossInput("");
    setFrontDirty(false);
    setGrossDirty(false);
    setPendingConfirm(null);
  }, [roundId, playerId]);

  if (rounds.length === 0) {
    return (
      <Card className="p-4">
        <h2 className="font-black">Log Round</h2>
        <p className="mt-2 text-sm text-slate-600">
          No rounds have been set up yet. An organizer can add rounds in Manage
          &gt; Rounds.
        </p>
      </Card>
    );
  }

  const selectedRound =
    rounds.find((round) => round.id === roundId) ?? rounds[0];
  if (!selectedRound) return null;

  // Whole-trip lock once the tournament has ended.
  if (trip.wrappedAt) {
    return (
      <div className="space-y-4">
        <SectionHeader title="Log Round" subtitle="This tournament has ended." />
        <Card className="p-6 text-center">
          <div className="text-3xl">🔒</div>
          <p className="mt-2 font-black text-ink">Tournament ended</p>
          <p className="mt-1 text-sm text-slate-500">
            Scores are locked. The owner can reopen the tournament from Admin.
          </p>
        </Card>
      </div>
    );
  }

  // Score entry is gated by the round lifecycle: the organizer must open the
  // round, and a finished round is locked.
  const life = roundLifecycle(selectedRound);

  // Hole-by-hole tournaments use the per-hole card instead of 9/18 totals.
  if (trip.scoringMode === "hole_by_hole") {
    // During play the scorecard goes straight to the top; the big header and
    // round picker only show when there's no live round on screen.
    const compact = life === "live";
    return (
      <div className="space-y-4">
        {compact ? (
          rounds.length > 1 ? (
            <div className="flex items-center justify-end">
              <label className="sr-only" htmlFor="round-pick">Round</label>
              <select
                id="round-pick"
                value={selectedRound.id}
                onChange={(event) => setRoundId(event.target.value)}
                className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[13px] font-bold text-slate-600"
              >
                {rounds.map((round) => (
                  <option key={round.id} value={round.id}>
                    {round.title}
                  </option>
                ))}
              </select>
            </div>
          ) : null
        ) : (
          <>
            <ScreenHeader
              img="/brand/tee-it-up.png"
              title="Tee It Up"
              subtitle="Enter every hole as you play. Anyone in your tee time can fill in the group."
            />
            <Card className="p-4">
              <label className="text-xs font-black uppercase text-slate-500">Round</label>
              <select
                value={selectedRound.id}
                onChange={(event) => setRoundId(event.target.value)}
                className="mt-2 w-full rounded-xl border border-slate-200 p-3 font-bold"
              >
                {rounds.map((round) => (
                  <option key={round.id} value={round.id}>
                    {round.title}
                  </option>
                ))}
              </select>
            </Card>
          </>
        )}
        {life !== "live" ? (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-[13px] text-amber-900">
            {life === "finished"
              ? "This round is finished and its cards are locked."
              : "This round hasn't opened yet. Scoring opens by itself 30 minutes before the first tee time - or an organizer can open it early from Home."}
          </div>
        ) : (
          <HoleByHoleEntry roundId={selectedRound.id} />
        )}
      </div>
    );
  }

  if (life !== "live") {
    return (
      <div className="space-y-4">
        <SectionHeader
          title="Log Round"
          subtitle="Pick a round to enter scores."
        />
        <Card className="p-4">
          <label className="text-xs font-black uppercase text-slate-500">
            Round
          </label>
          <select
            value={selectedRound.id}
            onChange={(event) => setRoundId(event.target.value)}
            className="mt-2 w-full rounded-xl border border-slate-200 p-3 font-bold"
          >
            {rounds.map((round) => (
              <option key={round.id} value={round.id}>
                {round.title}
              </option>
            ))}
          </select>
        </Card>
        <Card className="p-6 text-center">
          <div className="text-3xl">{life === "finished" ? "🔒" : "⛳"}</div>
          <p className="mt-2 font-black text-ink">
            {life === "finished"
              ? "This round is finished"
              : "This round hasn't started yet"}
          </p>
          <p className="mt-1 text-sm text-slate-500">
            {life === "finished"
              ? "Scores are locked for this round."
              : "The organizer needs to open this round before scores can be entered."}
          </p>
          {canManage ? (
            <div className="mt-4 flex justify-center">
              <RoundLifecycleButton round={selectedRound} compact />
            </div>
          ) : null}
        </Card>
      </div>
    );
  }

  // Grouped formats (scramble / best ball 2v2 & 4v4): one combined score per
  // side, entered against the round's matchups.
  if (selectedRound.groupSize != null) {
    return (
      <div className="space-y-4">
        <div className="relative pr-28">
          <SectionHeader
            title="Log Round"
            subtitle="Enter each side's total for the round. The app takes off each side's handicap strokes and the lower net total wins."
          />
          <img
            src="/brand/tee-it-up-birdy.png"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute -top-4 right-0 h-28 w-auto drop-shadow-[0_10px_14px_rgba(11,36,24,0.35)]"
          />
        </div>
        <Card className="p-4">
          <label className="text-xs font-black uppercase text-slate-500">
            Round
          </label>
          <select
            value={selectedRound.id}
            onChange={(event) => setRoundId(event.target.value)}
            className="mt-2 w-full rounded-xl border border-slate-200 p-3 font-bold"
          >
            {rounds.map((round) => (
              <option key={round.id} value={round.id}>
                {round.title}
              </option>
            ))}
          </select>
        </Card>
        <GroupedRoundEntry round={selectedRound} />
      </div>
    );
  }

  if (!canManage && selectablePlayers.length === 0) {
    return (
      <Card className="p-4">
        <h2 className="font-black">Log Round</h2>
        <p className="mt-2 text-sm text-slate-600">
          You&apos;re not on a team yet, so there&apos;s no scorecard to fill in.
          Ask your organizer to add you to a team and you&apos;ll be able to log
          your rounds here.
        </p>
      </Card>
    );
  }

  const selectedPlayer =
    selectablePlayers.find((player) => player.id === playerId) ??
    selectablePlayers[0];
  if (!selectedPlayer) return null;

  const existingScore = scores.find(
    (score) =>
      score.roundId === selectedRound.id && score.playerId === selectedPlayer.id
  );
  const existingFront = existingScore?.frontNineScore;
  const existingGross = existingScore?.grossScore;

  // Displayed value = what the user typed, otherwise the saved value.
  const frontValue = frontDirty
    ? frontInput
    : existingFront != null
    ? String(existingFront)
    : "";
  const grossValue = grossDirty
    ? grossInput
    : existingGross != null
    ? String(existingGross)
    : "";

  const isComplete = existingGross != null;
  const memberLocked = !canManage && isComplete;

  const parsedFront = Number(frontValue);
  const parsedGross = Number(grossValue);
  const hasFront = frontValue !== "" && Number.isFinite(parsedFront);
  const hasGross = grossValue !== "" && Number.isFinite(parsedGross);

  // A 9-hole round has one score - there's no front nine to enter first.
  const nine = selectedRound.holesCount === 9;
  // A gross score can never be submitted without a front nine (18 holes).
  const missingFrontForGross = hasGross && !hasFront && !nine;
  // Allow saving only if there's something new to save.
  const frontChanged = hasFront && parsedFront !== (existingFront ?? null);
  const grossChanged = hasGross && parsedGross !== (existingGross ?? null);
  const hasSomethingToSave =
    frontChanged ||
    grossChanged ||
    (hasFront && existingFront == null) ||
    (hasGross && existingGross == null);
  // What the database would refuse, said up front instead of "couldn't save".
  const scoreProblem = totalsProblem({
    nine,
    front: hasFront ? parsedFront : null,
    gross: hasGross ? parsedGross : null,
  });
  const canSave = hasSomethingToSave && !missingFrontForGross && !scoreProblem;

  const calculatedFrontNet = hasFront
    ? frontNineNetScore(
        selectedPlayer,
        selectedRound,
        parsedFront,
        courses,
        scoringSettings
      )
    : null;
  const calculatedNet = hasGross
    ? netScore(selectedPlayer, selectedRound, parsedGross, courses, scoringSettings)
    : null;
  const calculatedPlusMinus = hasGross
    ? playerNetToPar(
        selectedPlayer,
        selectedRound,
        parsedGross,
        courses,
        scoringSettings
      )
    : null;

  async function commitSave() {
    const finalGross = hasGross ? parsedGross : existingGross;
    // Nine holes: the "front" is the whole round, so the turn counters agree.
    const finalFront = nine ? finalGross : hasFront ? parsedFront : existingFront;

    // Wait for the save before telling anyone: a push saying "your score is
    // in" for a save that failed sent people looking for a score that wasn't.
    const saved = await upsertScore({
      roundId: selectedRound.id,
      playerId: selectedPlayer.id,
      frontNineScore: finalFront,
      grossScore: finalGross,
      enteredBy: user?.id ?? null,
    });
    if (!saved) {
      setPendingConfirm(null);
      setSaveFailed(true);
      return;
    }
    setSaveFailed(false);

    // Entering for someone else: tell them. An overwrite of what they already
    // had is essential; a fresh final score on a Pro trip asks them to confirm
    // it, which is what opens their awards vote.
    const forSomeoneElse =
      Boolean(user?.id) &&
      Boolean(selectedPlayer.accountId) &&
      selectedPlayer.accountId !== user?.id;
    if (forSomeoneElse) {
      const changedExisting =
        (grossChanged && existingGross != null) ||
        (frontChanged && existingFront != null);
      const finalizing = hasGross && existingGross == null;
      if (changedExisting) {
        void notify({
          userIds: [selectedPlayer.accountId],
          title: trip.name,
          message: `An organizer updated your ${selectedRound.title} score${finalGross != null ? ` to ${finalGross}` : ""}.`,
          category: "essential",
          url: `/t/${trip.joinCode}`,
        });
      } else if (finalizing && trip.isPro) {
        void notify({
          userIds: [selectedPlayer.accountId],
          title: trip.name,
          message: `Your final score for ${selectedRound.title} is in (${finalGross}). Open the app to confirm it and vote.`,
          category: "my_card",
          url: `/t/${trip.joinCode}`,
        });
      }
    }

    setLastSavedScore({
      playerName: selectedPlayer.name,
      roundTitle: selectedRound.title,
      frontNineScore: finalFront,
      grossScore: finalGross,
      savedType: finalGross != null ? "final" : "front",
    });

    // Fall back to showing the freshly saved values.
    setFrontInput("");
    setGrossInput("");
    setFrontDirty(false);
    setGrossDirty(false);
    setPendingConfirm(null);
  }

  function attemptSave() {
    if (!canSave) return;

    if (canManage) {
      void commitSave();
      return;
    }

    const parts: string[] = [];
    if (frontChanged && existingFront != null) {
      parts.push(`change your front nine from ${existingFront} to ${parsedFront}`);
    }
    if (grossChanged && existingGross != null) {
      parts.push(`change your final score from ${existingGross} to ${parsedGross}`);
    }
    const finalizing = hasGross && existingGross == null;

    let message = "";
    if (parts.length > 0) message = `You're about to ${parts.join(" and ")}. `;
    if (finalizing) {
      message +=
        "Submitting your 18-hole score finalizes this round - after this, only an organizer can change it. ";
    }
    message += "Continue?";

    if (parts.length > 0 || finalizing) {
      setPendingConfirm(message.trim());
    } else {
      void commitSave();
    }
  }

  return (
    <div className="space-y-4">
      <div className="relative pr-28">
        <ScreenHeader
          img="/brand/tee-it-up.png"
          title="Tee It Up"
          subtitle={
            selectedRound.holesCount === 9
              ? "A 9-hole round: enter each total when the nine is done."
              : canManage
              ? "Enter front 9 progress first, then final gross score after 18."
              : "Log your own round - front 9 after the turn, final gross after 18."
          }
        />
        <img
          src="/brand/tee-it-up-birdy.png"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute -top-4 right-0 h-28 w-auto drop-shadow-[0_10px_14px_rgba(11,36,24,0.35)]"
        />
      </div>

      {saveFailed ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
          That score didn&apos;t save - check your signal and tap save again. Nobody was told about it.
        </div>
      ) : null}

      {lastSavedScore ? (
        <Card className="border border-green-200 bg-green-50 p-4">
          <p className="font-black text-green-900">
            {lastSavedScore.savedType === "final"
              ? "✅ Final round submitted"
              : "✅ Front 9 progress saved"}
          </p>
          <p className="mt-2 text-sm font-semibold text-green-900">
            {lastSavedScore.playerName} · {lastSavedScore.roundTitle}
          </p>
          <p className="mt-1 text-sm text-green-800">
            Front {lastSavedScore.frontNineScore ?? "-"} · Final{" "}
            {lastSavedScore.grossScore ?? "Not submitted"}
          </p>
        </Card>
      ) : null}

      <Card className="p-4">
        <label className="text-xs font-black uppercase text-slate-500">
          Round
        </label>
        <select
          value={selectedRound.id}
          onChange={(event) => setRoundId(event.target.value)}
          className="mt-2 w-full rounded-xl border border-slate-200 p-3 font-bold"
        >
          {rounds.map((round) => (
            <option key={round.id} value={round.id}>
              {round.title}
            </option>
          ))}
        </select>

        <label className="mt-4 block text-xs font-black uppercase text-slate-500">
          Player
        </label>
        {canManage ? (
          <select
            value={selectedPlayer.id}
            onChange={(event) => setPlayerId(event.target.value)}
            className="mt-2 w-full rounded-xl border border-slate-200 p-3 font-bold"
          >
            {selectablePlayers.map((player) => (
              <option key={player.id} value={player.id}>
                {player.name}
              </option>
            ))}
          </select>
        ) : (
          <div className="mt-2 flex w-full items-center gap-2.5 rounded-xl border border-slate-200 bg-[#f3efe6] p-3 font-bold">
            <PlayerAvatar
              avatarId={selectedPlayer.avatarId}
              emoji={selectedPlayer.avatarEmoji}
              name={selectedPlayer.name}
              size={28}
              playerId={selectedPlayer.id}
            />
            {selectedPlayer.name}
          </div>
        )}

        {canManage && user?.id && selectedPlayer.accountId !== user.id ? (
          <div className="mt-2 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm font-semibold text-blue-900">
            You&apos;re entering a score for {selectedPlayer.name}, not yourself.
          </div>
        ) : null}

        {existingScore ? (
          <div className="mt-4 rounded-xl bg-[#f3efe6] p-3 text-sm text-slate-600">
            Existing entry: Front {existingScore.frontNineScore ?? "-"} · Final{" "}
            {existingScore.grossScore ?? "Not submitted"}
          </div>
        ) : null}

        {memberLocked ? (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <p className="font-black">Final score submitted</p>
            <p className="mt-1">
              This round is complete and locked. Contact your organizer if
              something needs to be adjusted.
            </p>
          </div>
        ) : (
          <>
            {nine ? null : (
              <>
                <label className="mt-4 block text-xs font-black uppercase text-slate-500">
                  Front 9 Score
                </label>
                <input
                  value={frontValue}
                  onChange={(event) => {
                    setFrontInput(event.target.value);
                    setFrontDirty(true);
                  }}
                  className="mt-2 w-full rounded-xl border border-slate-200 p-3 text-lg font-black"
                  placeholder="Example: 42"
                  inputMode="numeric"
                />
              </>
            )}

            <label className="mt-4 block text-xs font-black uppercase text-slate-500">
              {nine ? "Gross Score (9 holes)" : "Final Gross Score"}
            </label>
            <input
              value={grossValue}
              onChange={(event) => {
                setGrossInput(event.target.value);
                setGrossDirty(true);
              }}
              className="mt-2 w-full rounded-xl border border-slate-200 p-3 text-lg font-black"
              placeholder={nine ? "Example: 42" : "Enter front 9 first"}
              inputMode="numeric"
            />

            <div className={`mt-4 grid gap-2 ${nine ? "grid-cols-2" : "grid-cols-3"}`}>
              <div className={`rounded-xl bg-[#f3efe6] p-3 text-center ${nine ? "hidden" : ""}`}>
                <p className="text-xs font-bold text-slate-500">Front Net</p>
                <p className="mt-1 text-lg font-black">
                  {calculatedFrontNet === null
                    ? "-"
                    : calculatedFrontNet.toFixed(1)}
                </p>
              </div>
              <div className="rounded-xl bg-[#f3efe6] p-3 text-center">
                <p className="text-xs font-bold text-slate-500">Final Net</p>
                <p className="mt-1 text-lg font-black">{calculatedNet ?? "-"}</p>
              </div>
              <div className="rounded-xl bg-[#f3efe6] p-3 text-center">
                <p className="text-xs font-bold text-slate-500">Net +/-</p>
                <p className="mt-1 text-lg font-black">
                  {formatPlusMinus(calculatedPlusMinus)}
                </p>
              </div>
            </div>

            {scoreProblem ? (
              <p className="mt-3 text-sm font-semibold text-amber-700">{scoreProblem}</p>
            ) : null}

            {missingFrontForGross ? (
              <p className="mt-3 text-sm font-semibold text-amber-700">
                Enter the front 9 score before submitting the final round - both
                are required.
              </p>
            ) : null}

            {pendingConfirm ? (
              <div className="mt-5 rounded-xl border border-amber-300 bg-amber-50 p-4">
                <p className="text-sm font-semibold text-amber-900">
                  {pendingConfirm}
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    onClick={() => setPendingConfirm(null)}
                    className="rounded-xl border border-slate-300 bg-white py-3 font-black text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => void commitSave()}
                    className="rounded-xl bg-fairway-900 py-3 font-black text-white"
                  >
                    Yes, Save
                  </button>
                </div>
              </div>
            ) : (
              <button
                onClick={attemptSave}
                className="mt-5 w-full rounded-xl bg-fairway-900 py-3 font-black text-white disabled:bg-slate-300"
                disabled={!canSave}
              >
                {hasGross ? "Submit Final Round" : nine ? "Submit Score" : "Save Front 9 Progress"}
              </button>
            )}
          </>
        )}
      </Card>

      <Card className="p-4">
        <h2 className="font-black">Submitted Scores</h2>
        <div className="mt-3 space-y-2">
          {scores.map((score) => {
            const player = players.find((item) => item.id === score.playerId);
            const round = rounds.find((item) => item.id === score.roundId);
            return (
              <div
                key={`${score.roundId}-${score.playerId}`}
                className="flex items-center justify-between rounded-xl bg-[#f3efe6] p-3 text-sm"
              >
                <div className="flex items-center gap-2.5">
                  <PlayerAvatar
                    avatarId={player?.avatarId}
                    emoji={player?.avatarEmoji}
                    name={player?.name ?? score.playerId}
                    size={32}
                    playerId={score.playerId}
                  />
                  <div>
                    <p className="font-bold">{player?.name ?? score.playerId}</p>
                    <p className="text-xs text-slate-500">
                      {round?.title ?? score.roundId}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="font-black">Final {score.grossScore ?? "-"}</p>
                  <p className="text-xs text-slate-500">
                    Front {score.frontNineScore ?? "-"}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
