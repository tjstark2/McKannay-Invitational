"use client";

import { ratingSlopeProblem } from "@/lib/courseChecks";
import { addCourseTee } from "@/lib/supabase/courseHoles";
import { startUpgrade, upgradeOrCheckout, useBillingConfig } from "@/lib/billing";
import { PRO_HEADLINES } from "@/features/pro/proFeatures";
import { useEffect, useMemo, useState } from "react";
import { LoadingScreen } from "@/components/ui/LoadingScreen";
import { useRouter } from "next/navigation";
import { useAuth } from "@/features/auth/AuthContext";
import { getSupabaseClient } from "@/lib/supabase/client";
import { createTrip, insertCourse, insertRound, insertTeeTime, tripExists } from "@/lib/supabase/queries";
import { AuthShell } from "@/features/auth/AuthShell";
import { ImagePlus } from "lucide-react";
import { BackgroundPicker } from "@/features/trip/components/BackgroundPicker";
import { STOCK_BACKGROUNDS } from "@/lib/backgrounds";
import { setHeaderBackground } from "@/lib/supabase/backgrounds";
import { StateSelect } from "@/features/account/identity";
import { loadFriendsData } from "@/lib/supabase/friends";
import { addDays, dateLabelFor, timeZoneForState } from "@/lib/roundDates";

type FmtOpt = {
  id: string;
  label: string;
  format: "casual" | "scramble" | "best_ball" | "match_play" | "net_score" | "alternate_shot" | "stableford" | "shamble";
  groupSize: number | null;
  teePer: number; // players per tee-time group
  increment: number; // roster must be a multiple of this (1 = any)
  desc: string;
};

const FORMATS: FmtOpt[] = [
  { id: "casual", label: "Casual", format: "casual", groupSize: null, teePer: 4, increment: 1, desc: "Just track scores - no points or head-to-head." },
  { id: "scramble_2", label: "Scramble · 2 v 2", format: "scramble", groupSize: 2, teePer: 4, increment: 4, desc: "Both partners hit, pick the best shot, play from there - one score per pair." },
  { id: "scramble_4", label: "Scramble · 4 v 4", format: "scramble", groupSize: 4, teePer: 8, increment: 8, desc: "All four hit, pick the best shot, play from there - one score per team." },
  { id: "bestball_2", label: "Best Ball · 2 v 2", format: "best_ball", groupSize: 2, teePer: 4, increment: 4, desc: "Everyone plays their own ball; the better net score of each pair counts on every hole." },
  { id: "bestball_4", label: "Best Ball · 4 v 4", format: "best_ball", groupSize: 4, teePer: 8, increment: 8, desc: "Everyone plays their own ball; the best net score of each foursome counts on every hole." },
  { id: "match_play", label: "Singles Match Play", format: "match_play", groupSize: null, teePer: 4, increment: 1, desc: "One against one - win more holes than your opponent to win the point." },
  { id: "alternate_shot", label: "Alternate Shot · 2 v 2", format: "alternate_shot", groupSize: 2, teePer: 4, increment: 4, desc: "Pairs play one ball, taking turns; one score per pair." },
  { id: "shamble", label: "Shamble · 2 v 2", format: "shamble", groupSize: null, teePer: 4, increment: 4, desc: "Best drive, then everyone plays their own ball in; better net counts." },
  { id: "net_score", label: "Net Stroke Play", format: "net_score", groupSize: null, teePer: 4, increment: 1, desc: "Everyone plays their own ball; the lowest net cards score points for their team." },
  { id: "stableford", label: "Stableford", format: "stableford", groupSize: null, teePer: 4, increment: 1, desc: "Points per hole from net score; most points wins. Needs hole-by-hole scoring (Pro)." },
];

type CourseDraft = { name: string; par: string; tees?: string; yardage?: string; rating?: string; slope?: string; bg?: string | null };
type RoundDraft = { presetId: string; courseIdx: number; arrival: string; teeTimes: string[]; date?: string };

function teeCountFor(roster: number, teePer: number) {
  return Math.max(1, Math.ceil((roster || 4) / teePer));
}

// Celebration: a short WebAudio fanfare + a DOM confetti burst.
function playChime() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ac = new Ctx();
    const notes = [523, 659, 784, 1047];
    let t = ac.currentTime;
    notes.forEach((f) => {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = "triangle";
      o.frequency.value = f;
      o.connect(g);
      g.connect(ac.destination);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.22, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      o.start(t);
      o.stop(t + 0.3);
      t += 0.1;
    });
  } catch {
    /* audio unavailable */
  }
}

function fireConfetti(count = 90) {
  if (typeof document === "undefined") return;
  const cols = ["#e7c869", "#34d399", "#3b82f6", "#e5484d", "#f3b50a"];
  const wrap = document.createElement("div");
  wrap.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:200;overflow:hidden";
  for (let i = 0; i < count; i++) {
    const p = document.createElement("div");
    const size = 6 + Math.random() * 6;
    p.style.cssText = `position:absolute;top:-20px;left:${Math.random() * 100}%;width:${size}px;height:${size * 1.5}px;background:${cols[i % cols.length]};border-radius:2px;opacity:.9;transform:rotate(${Math.random() * 360}deg);transition:transform ${1.6 + Math.random()}s linear, top ${1.6 + Math.random()}s linear, opacity 2s`;
    wrap.appendChild(p);
  }
  document.body.appendChild(wrap);
  requestAnimationFrame(() => {
    wrap.querySelectorAll("div").forEach((el) => {
      (el as HTMLElement).style.top = "110%";
      (el as HTMLElement).style.transform = `rotate(${Math.random() * 720}deg)`;
      (el as HTMLElement).style.opacity = "0";
    });
  });
  setTimeout(() => wrap.remove(), 3000);
}

// Build a friendly display string from two yyyy-mm-dd values, e.g. "Sep 10 - 13, 2026".
function formatDateRange(from: string, to: string): string {
  if (!from) return "";
  const f = new Date(from + "T00:00:00");
  const t = to ? new Date(to + "T00:00:00") : f;
  const mon = (d: Date) => d.toLocaleDateString("en-US", { month: "short" });
  const yr = t.getFullYear();
  if (f.getTime() === t.getTime()) {
    return `${mon(f)} ${f.getDate()}, ${yr}`;
  }
  if (f.getMonth() === t.getMonth() && f.getFullYear() === t.getFullYear()) {
    return `${mon(f)} ${f.getDate()} - ${t.getDate()}, ${yr}`;
  }
  return `${mon(f)} ${f.getDate()} - ${mon(t)} ${t.getDate()}, ${yr}`;
}

// "08:00" -> "8:00 AM"; "13:30" -> "1:30 PM"; "" -> "".
function to12h(hhmm: string): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec((hhmm || "").trim());
  if (!m) return "";
  let h = parseInt(m[1], 10);
  const min = m[2];
  const ampm = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return `${h}:${min} ${ampm}`;
}

// Example times for the placeholder only: 8:00, 8:10, 8:20, ...
function staggerTee(index: number): string {
  const total = 8 * 60 + index * 10;
  const hh = Math.floor(total / 60) % 24;
  const mm = total % 60;
  return to12h(`${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`);
}

// Tee-time inputs are free text (so we can show "8:00 AM" examples). Keep what
// the user typed, converting 24h "HH:MM". Blank stays blank: made-up sample
// times used to be saved as real ones, and the tee-time reminders and groups
// then ran on them. The organizer sets real times when they make the groups.
function normTee(raw: string): string {
  const s = (raw || "").trim();
  if (!s) return "";
  return to12h(s) || s;
}

const SKIP_WORDS = new Set(["THE", "OF", "AND", "A", "AN", "ANNUAL", "AT", "IN"]);
/** "3rd Annual Stark-Young Invitational" -> "SYI2026". A suggestion only. */
function suggestCode(name: string, year: number): string {
  const words = name
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .split(" ")
    .filter((w) => w && !SKIP_WORDS.has(w) && !/^\d+(ST|ND|RD|TH)?$/.test(w));
  if (words.length === 0) return "";
  const letters = words.length === 1 ? words[0].slice(0, 4) : words.slice(0, 4).map((w) => w[0]).join("");
  return `${letters}${year}`;
}

export default function CreatePage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  const [step, setStep] = useState(1);
  const [createdCode, setCreatedCode] = useState<string | null>(null);
  const [createdTripId, setCreatedTripId] = useState<string | null>(null);
  const [upgrading, setUpgrading] = useState(false);
  const [bgPickerIdx, setBgPickerIdx] = useState<number | null>(null);
  const [headerBg, setHeaderBg] = useState<string | null>(null);
  const [headerPicking, setHeaderPicking] = useState(false);
  const [checkingCode, setCheckingCode] = useState(false);

  async function goFromBasics() {
    const supabase = getSupabaseClient();
    const code = joinCode.trim().toUpperCase();
    if (!supabase) {
      setStep(2);
      return;
    }
    setCheckingCode(true);
    setError(null);
    try {
      if (await tripExists(supabase, code)) {
        // Our own suggestion was taken: quietly try the next free one.
        if (!codeTouched) {
          for (let n = 2; n <= 9; n++) {
            const alt = `${code}${n}`;
            if (!(await tripExists(supabase, alt))) {
              setJoinCode(alt);
              setStep(2);
              return;
            }
          }
        }
        setError(`Join code "${code}" is already taken - pick another.`);
        return;
      }
      setStep(2);
    } finally {
      setCheckingCode(false);
    }
  }
  const [name, setName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  // Until they type their own code, keep suggesting one from the name.
  const [codeTouched, setCodeTouched] = useState(false);
  const [location, setLocation] = useState("");
  const [stateAbbr, setStateAbbr] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [oddConfirm, setOddConfirm] = useState(false);
  const [postStep, setPostStep] = useState<0 | 1>(0);
  const [upgradedNow, setUpgradedNow] = useState(false);
  const [proCheckoutUrl, setProCheckoutUrl] = useState<string | null>(null);
  const billing = useBillingConfig();
  // Pro is free while in preview, so everyone starts with it. Once billing is
  // live, tournaments start Free and the finish screen offers Pro - no sales
  // page before they've even named the trip.
  const wantsPro = !billing?.live;
  const [templateUsed, setTemplateUsed] = useState<"ryder" | "points" | "casual" | null>(null);
  const [invitePeople, setInvitePeople] = useState<{ id: string; name: string; sub: string }[]>([]);
  const [invited, setInvited] = useState<Set<string>>(new Set());
  const [teamAName, setTeamAName] = useState("Team A");
  const [teamBName, setTeamBName] = useState("Team B");
  const [rosterSize, setRosterSize] = useState("12");
  const [courses, setCourses] = useState<CourseDraft[]>([{ name: "", par: "72", bg: null }]);
  const [setRoundsNow, setSetRoundsNow] = useState<boolean>(true);
  const [rounds, setRounds] = useState<RoundDraft[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && !user) router.replace("/");
  }, [user, loading, router]);

  useEffect(() => {
    // Land on the rounds step with a real plan filled in - one round per trip
    // day, team games - rather than a single "Casual" round that scores no
    // points unless they notice and change it.
    if (step === 7 && setRoundsNow && rounds.length === 0) {
      applyTemplate("ryder");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, setRoundsNow]);

  useEffect(() => {
    if (createdCode) {
      playChime();
      fireConfetti(130);
    }
  }, [createdCode]);

  useEffect(() => {
    if (!createdCode || postStep !== 1 || !user) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    let active = true;
    (async () => {
      const people = new Map<string, { id: string; name: string; sub: string }>();
      const nameOf = (p: { first_name: string | null; last_name: string | null; username: string | null }) =>
        [p.first_name, p.last_name].filter(Boolean).join(" ") || p.username || "Player";
      try {
        const fd = await loadFriendsData(supabase, user.id);
        fd.friends.forEach((f) =>
          people.set(f.profile.id, { id: f.profile.id, name: nameOf(f.profile), sub: f.profile.username ? `@${f.profile.username}` : "Friend" })
        );
      } catch { /* ignore */ }
      try {
        const { data: myTrips } = await supabase.from("trip_members").select("trip_id").eq("user_id", user.id);
        const tripIds = (myTrips ?? []).map((r) => (r as { trip_id: string }).trip_id).filter(Boolean);
        if (tripIds.length) {
          const { data: pls } = await supabase.from("players").select("account_id").in("trip_id", tripIds).not("account_id", "is", null);
          const accts = Array.from(new Set((pls ?? []).map((r) => (r as { account_id: string }).account_id)))
            .filter((a) => a && a !== user.id && !people.has(a));
          if (accts.length) {
            const { data: profs } = await supabase.from("public_profiles").select("id,username,first_name,last_name").in("id", accts);
            (profs ?? []).forEach((p) => {
              const pr = p as { id: string; username: string | null; first_name: string | null; last_name: string | null };
              if (!people.has(pr.id)) people.set(pr.id, { id: pr.id, name: nameOf(pr), sub: "Played before" });
            });
          }
        }
      } catch { /* ignore */ }
      if (active) setInvitePeople(Array.from(people.values()).slice(0, 12));
    })();
    return () => { active = false; };
  }, [createdCode, postStep, user]);

  const roster = Number(rosterSize) || 12;
  const realCourses = useMemo(() => courses.filter((c) => c.name.trim()), [courses]);
  // A slope or rating typo silently skews every stroke - stop it here.
  const courseProblem =
    realCourses
      .map((c) => ratingSlopeProblem(c.rating ? Number(c.rating) : null, c.slope ? Number(c.slope) : null, Number(c.par) || 72))
      .find((x): x is string => Boolean(x)) ?? null;
  const availableFormats = useMemo(
    // Stableford and shamble score every hole, so they need hole-by-hole scoring (Pro).
    () => FORMATS.filter((f) => (f.increment <= 1 || roster % f.increment === 0) && (wantsPro || (f.format !== "stableford" && f.format !== "shamble"))),
    [roster, wantsPro]
  );

  function presetById(id: string): FmtOpt {
    return FORMATS.find((f) => f.id === id) ?? FORMATS[0];
  }
  /** Round i plays on day i of the trip, unless they picked a date. Never past the last day. */
  function roundDateFor(r: RoundDraft, i: number): string {
    if (r.date) return r.date;
    if (!startDate) return "";
    const d = addDays(startDate, i);
    return endDate && d > endDate ? endDate : d;
  }

  function newRound(): RoundDraft {
    const p = availableFormats[0] ?? FORMATS[0];
    return { presetId: p.id, courseIdx: 0, arrival: "", teeTimes: Array(teeCountFor(roster, p.teePer)).fill("") };
  }
  /** One round per trip day, filled from a template. Everything stays editable. */
  function applyTemplate(kind: "ryder" | "points" | "casual") {
    setTemplateUsed(kind);
    const days = startDate && endDate ? Math.min(7, Math.max(1, Math.round((Date.parse(endDate) - Date.parse(startDate)) / 86400000) + 1)) : Math.max(1, rounds.length || 3);
    const ok = (id: string) => (availableFormats.some((f) => f.id === id) ? id : "match_play");
    const plan: string[] = Array.from({ length: days }, (_, i) => {
      if (kind === "points") return "net_score";
      if (kind === "casual") return "casual";
      if (days === 1) return ok("match_play");
      if (i === days - 1) return "match_play"; // singles to finish
      return i % 2 === 0 ? ok("bestball_2") : ok("scramble_2");
    });
    setRounds(
      plan.map((presetId, i) => {
        const p = presetById(presetId);
        return { presetId, courseIdx: Math.min(i, Math.max(0, realCourses.length - 1)), arrival: "", teeTimes: Array(teeCountFor(roster, p.teePer)).fill("") };
      })
    );
  }

  function changeFormat(i: number, presetId: string) {
    const p = presetById(presetId);
    const count = teeCountFor(roster, p.teePer);
    setRounds((prev) =>
      prev.map((x, j) => {
        if (j !== i) return x;
        const tt = x.teeTimes.slice(0, count);
        while (tt.length < count) tt.push("");
        return { ...x, presetId, teeTimes: tt };
      })
    );
  }

  // What's stopping each step, in plain words - shown when they tap Next
  // instead of leaving a grey button that won't say why.
  const minStartStr = new Date(Date.now() - 6 * 86400000)
    .toISOString()
    .slice(0, 10);
  const step1Problem = !name.trim() ? "Give your tournament a name." : !joinCode.trim() ? "Add a join code." : null;
  const step2Problem = !stateAbbr.trim() ? "Pick a state from the list." : !location.trim() ? "Add the town or area you're playing." : null;
  const step3Problem = !startDate
    ? "Pick the first day of the trip."
    : startDate < minStartStr
    ? "The start date can't be more than 6 days ago."
    : !endDate
    ? "Pick the last day of the trip."
    : endDate < startDate
    ? "The last day must be on or after the first day."
    : null;
  const step4Problem = !teamAName.trim() || !teamBName.trim() ? "Give both teams a name." : null;
  const step5Problem =
    roster < 2 ? "You need at least 2 players." : roster % 2 !== 0 && !oddConfirm ? "Tick the box to go ahead with an odd number." : null;

  async function finish() {
    if (!user) return;
    const supabase = getSupabaseClient();
    if (!supabase) {
      setError("Can't reach the server right now.");
      return;
    }
    setBusy(true);
    setError(null);
    const code = joinCode.trim().toUpperCase();
    const displayDates = formatDateRange(startDate, endDate);
    const combinedLocation = [location.trim(), stateAbbr.trim()]
      .filter(Boolean)
      .join(", ");
    try {
      const created = await createTrip(supabase, {
        name,
        joinCode: code,
        location: combinedLocation,
        dates: displayDates,
        teamAName,
        teamBName,
        rosterSize: roster,
        defaultFormat: rounds[0] ? presetById(rounds[0].presetId).id : undefined,
        ownerId: user.id,
      });
      if (!created.ok || !created.tripId) {
        setBusy(false);
        setError(created.error ?? "Something went wrong.");
        return;
      }
      const tripId = created.tripId;

      // Structured state. Pro is NOT set here any more - only the server can
      // switch it on (free in preview, after payment once billing is live).
      try {
        await supabase
          .from("trips")
          .update({
            state: stateAbbr.trim() || null,
            // Where the golf is: the state they named, else this phone's zone.
            // The round engine runs every tee time on this clock.
            time_zone: timeZoneForState(stateAbbr) ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
          })
          .eq("id", tripId);
      } catch {
        /* non-fatal */
      }

      if (headerBg) {
        try {
          await setHeaderBackground(supabase, tripId, headerBg);
        } catch {
          /* non-fatal */
        }
      }

      const courseIds: string[] = [];
      for (const c of realCourses) {
        const id = await insertCourse(supabase, tripId, {
          name: c.name.trim(),
          par: Number(c.par) || 72,
          rating: Number(c.rating) || 72,
          slope: Number(c.slope) || 113,
          teeName: c.tees?.trim() || undefined,
          yardage: c.yardage ? Number(c.yardage) : undefined,
          imageUrl: c.bg ?? undefined,
        });
        courseIds.push(id);
        // Rating and slope typed here are a real tee set - save it as one, so
        // the organizer doesn't have to type it again in Manage > Courses.
        if (Number(c.rating) > 0 && Number(c.slope) > 0) {
          await addCourseTee(supabase, id, {
            name: c.tees?.trim() || "Blue",
            yardage: c.yardage ? Number(c.yardage) : null,
            rating: Number(c.rating),
            slope: Number(c.slope),
          });
        }
      }

      if (setRoundsNow) {
        let n = 0;
        for (const r of rounds) {
          const roundDate = roundDateFor(r, n) || null;
          n += 1;
          const p = presetById(r.presetId);
          const teeTimes = r.teeTimes.map((t) => normTee(t)).filter(Boolean);
          const arrival = to12h(r.arrival);
          const roundId = await insertRound(supabase, tripId, {
            roundNumber: n,
            title: `Round ${n}`,
            dateLabel: dateLabelFor(roundDate),
            roundDate,
            courseId: courseIds[r.courseIdx] ?? courseIds[0] ?? "",
            format: p.format,
            groupSize: p.groupSize,
            pointsAvailable: 1,
            arrivalTime: arrival,
          });
          let order = 0;
          for (const t of teeTimes) {
            order += 1;
            await insertTeeTime(supabase, roundId, t, order);
          }
        }
      }

      // The up-front Pro choice, now that everything else is saved. In preview
      // this grants it; with billing live it hands back a checkout page,
      // offered on the finish screen rather than yanking them away mid-setup.
      if (wantsPro) {
        const r = await startUpgrade("pro", { tripId, returnPath: `/manage/${code}` });
        if (r.status === "granted") setUpgradedNow(true);
        else if (r.status === "checkout") setProCheckoutUrl(r.url);
      }

      setCreatedTripId(tripId);
      setCreatedCode(code);
      setBusy(false);
    } catch (e) {
      setBusy(false);
      setError(e instanceof Error ? e.message : "Something went wrong.");
    }
  }

  if (loading || !user) {
    return (
      <LoadingScreen />
    );
  }

  if (createdCode) {
    const isPro = upgradedNow;
    const joinUrl = `https://www.tourneybirdie.com/t/${createdCode}`;
    const share = async (e: React.MouseEvent<HTMLButtonElement>) => {
      const btn = e.currentTarget;
      const text = `Join my tournament "${name}" on TourneyBirdie - code ${createdCode}`;
      try {
        // The share sheet adds the link itself; putting it in the text too
        // showed it twice in iMessage.
        if (navigator.share) await navigator.share({ title: "TourneyBirdie", text, url: joinUrl });
        else {
          await navigator.clipboard.writeText(`${text}\n${joinUrl}`);
          const was = btn.textContent;
          btn.textContent = "✓ Copied - paste it in your group chat";
          setTimeout(() => {
            btn.textContent = was;
          }, 2500);
        }
      } catch { /* ignore */ }
    };
    const upgradeNow = async () => {
      if (proCheckoutUrl) {
        window.location.href = proCheckoutUrl;
        return;
      }
      if (!createdTripId) return;
      setUpgrading(true);
      const r = await upgradeOrCheckout("pro", { tripId: createdTripId, returnPath: `/manage/${createdCode}` });
      setUpgrading(false);
      if (r.status === "granted") setUpgradedNow(true);
      else if (r.status === "error") setError(r.error);
    };
    return (
      <AuthShell>
        {postStep === 0 ? (
          <div className="text-center">
            <img src="/create-mascot.png" alt="" className="mx-auto h-40 w-auto" />
            <h1 className="mt-1 text-3xl font-black text-fairway-900">
              {isPro ? "Pro tournament created! ✨" : "Tournament created! 🎉"}
            </h1>
            <p className="mt-1 text-sm text-slate-500">Share this code so players can join.</p>
            <div className="mx-auto mt-4 rounded-2xl border-2 border-dashed border-accent bg-white p-4">
              <div className="text-[11px] font-black uppercase tracking-wide text-slate-500">Join code</div>
              <div className="text-4xl font-black tracking-[4px] text-fairway-900">{createdCode}</div>
            </div>

            {isPro ? (
              <div className="mt-4 rounded-2xl border-[1.5px] border-emerald-200 bg-emerald-50 p-4 text-left">
                <p className="font-black text-emerald-900">✨ Pro is on - you unlocked:</p>
                <ul className="mt-2 space-y-1.5 text-[13.5px] text-emerald-900">
                  {PRO_HEADLINES.map((f) => (
                    <li key={f.title}>{f.emoji} {f.title}</li>
                  ))}
                </ul>
                <p className="mt-3 text-[13px] font-bold text-emerald-900">Next: invite players, set the teams, and add each course's holes in Manage. Rounds open by themselves on the day.</p>
              </div>
            ) : (
              <div className="mt-4 rounded-2xl border-[1.5px] border-amber-200 bg-amber-50 p-4 text-left">
                <p className="font-black text-amber-900">💡 You&apos;re on Free - Pro would add:</p>
                <ul className="mt-2 space-y-1.5 text-[13.5px] text-amber-900">
                  {PRO_HEADLINES.map((f) => (
                    <li key={f.title}>{f.emoji} {f.title}</li>
                  ))}
                </ul>
                <button onClick={upgradeNow} disabled={upgrading} className="mt-3 w-full rounded-2xl bg-accent px-4 py-3 font-black text-ink disabled:opacity-50">{upgrading ? "Upgrading…" : proCheckoutUrl ? `Finish upgrading to Pro${billing?.prices.pro ? ` - ${billing.prices.pro}` : ""}` : "Upgrade to Pro ✨"}</button>
              </div>
            )}

            <button onClick={() => setPostStep(1)} className="mt-6 w-full rounded-2xl bg-fairway-900 px-4 py-4 font-black text-white">Next: invite your crew →</button>
          </div>
        ) : (
          <div>
            <h1 className="text-3xl font-black text-fairway-900">Invite your crew</h1>
            <p className="mt-1 text-sm text-slate-500">Share the code now, or later - players can also enter it themselves.</p>
            <div className="mt-4 rounded-2xl border-2 border-dashed border-accent bg-white p-4 text-center">
              <div className="text-[11px] font-black uppercase tracking-wide text-slate-500">Join code</div>
              <div className="text-4xl font-black tracking-[4px] text-fairway-900">{createdCode}</div>
              <button onClick={share} className="mt-3 w-full rounded-2xl border-[1.5px] border-fairway-900 px-4 py-2.5 font-black text-fairway-900">📋 Copy / Share</button>
            </div>

            {invitePeople.length > 0 ? (
              <div className="mt-4">
                <p className="mb-2 text-xs font-black uppercase tracking-wide text-slate-500">Invite friends &amp; past players</p>
                <div className="space-y-2">
                  {invitePeople.map((person) => (
                    <div key={person.id} className="flex items-center justify-between rounded-2xl border-[1.5px] border-sand-200 bg-white p-3">
                      <div className="min-w-0">
                        <p className="truncate font-black text-ink">{person.name}</p>
                        <p className="text-xs text-slate-400">{person.sub}</p>
                      </div>
                      <button
                        onClick={async () => {
                          const supabase = getSupabaseClient();
                          if (supabase && createdTripId) {
                            try {
                              await supabase.from("trip_members").insert({ trip_id: createdTripId, user_id: person.id, role: "member", status: "invited" });
                            } catch { /* best effort */ }
                          }
                          setInvited((prev) => new Set(prev).add(person.id));
                        }}
                        disabled={invited.has(person.id)}
                        className="ml-3 shrink-0 rounded-xl bg-fairway-900 px-3 py-1.5 text-sm font-black text-white disabled:bg-emerald-100 disabled:text-emerald-700"
                      >
                        {invited.has(person.id) ? "Invited ✓" : "Invite"}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {/* Straight to Manage: its "Ready to tee off?" list is the to-do for
                everything left (players, teams, each hole's par). */}
            <button onClick={() => router.push(`/manage/${createdCode}`)} className="mt-6 w-full rounded-2xl bg-fairway-900 px-4 py-4 font-black text-white">Finish setting up →</button>
            <button onClick={() => router.push(`/t/${createdCode}`)} className="mt-2 w-full text-center text-sm font-bold text-slate-500">Open the tournament</button>
          </div>
        )}
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <div>
        <div className="mb-4 flex items-center gap-1.5">
          {[1, 2, 3, 4, 5, 6, 7].map((s) => (
            <span key={s} className={`h-1.5 flex-1 rounded-full ${s <= step ? "bg-fairway-900" : "bg-sand-200"}`} />
          ))}
        </div>

        {step === 1 ? (
          <div>
            <StepHead n="1" title="Name your tournament" />
            <div className="mt-4 space-y-4">
              <Field label="Tournament name">
                <input
                  className={inp}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (!codeTouched) setJoinCode(suggestCode(e.target.value, new Date().getFullYear()));
                    setError(null);
                  }}
                  placeholder="3rd Annual McKannay Invitational"
                />
              </Field>
              <Field label="Join code" hint="players type this to join">
                <input className={inp} value={joinCode} onChange={(e) => { setJoinCode(e.target.value.replace(/[^a-zA-Z0-9]/g, "").toUpperCase()); setCodeTouched(true); setError(null); }} placeholder="MCK2027" autoCapitalize="characters" />
                <p className="mt-1.5 text-[12px] text-slate-400">
                  {codeTouched ? "Letters and numbers only." : "Made from your tournament name - change it to anything you like."}
                </p>
              </Field>
            </div>
            {error ? (<p className="mt-3 text-sm font-bold text-team-north">{error}</p>) : null}
            <NavRow backLabel="Cancel" onBack={() => router.push("/home")} onNext={goFromBasics} problem={step1Problem} nextDisabled={checkingCode} nextLabel={checkingCode ? "Checking…" : "Next"} />
          </div>
        ) : null}

        {step === 2 ? (
          <div>
            <StepHead n="2" title="Where are you playing?" />
            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Town or area"><input className={inp} value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Hilton Head" /></Field>
                <Field label="State"><StateSelect value={stateAbbr} onChange={setStateAbbr} /></Field>
              </div>
            </div>
            <p className="mt-2 text-[12px] text-slate-400">The state sets the time zone for tee times and reminders.</p>
            <NavRow onBack={() => setStep(1)} onNext={() => setStep(3)} problem={step2Problem} />
          </div>
        ) : null}

        {step === 3 ? (
          <div>
            <StepHead n="3" title="When's the trip?" />
            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <Field label="From">
                  <input
                    className={inp}
                    type="date"
                    min={minStartStr}
                    value={startDate}
                    onChange={(e) => {
                      const v = e.target.value;
                      setStartDate(v);
                      // The last day follows the first until they set it.
                      if (v && (!endDate || endDate < v)) setEndDate(v);
                    }}
                  />
                </Field>
                <Field label="To"><input className={inp} type="date" min={startDate || minStartStr} value={endDate} onChange={(e) => setEndDate(e.target.value)} /></Field>
              </div>
              <p className="text-[12px] text-slate-400">Already teed off? You can start a tournament up to 6 days after it began.</p>
            </div>
            <NavRow onBack={() => setStep(2)} onNext={() => setStep(4)} problem={step3Problem} />
          </div>
        ) : null}

        {step === 4 ? (
          <div>
            <StepHead n="4" title="Name your teams" />
            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Team A name"><input className={inp} value={teamAName} onChange={(e) => setTeamAName(e.target.value)} /></Field>
                <Field label="Team B name"><input className={inp} value={teamBName} onChange={(e) => setTeamBName(e.target.value)} /></Field>
              </div>
            </div>
            <p className="mt-2 text-[12px] text-slate-400">You can rename them any time, and put players on teams later.</p>
            <NavRow onBack={() => setStep(3)} onNext={() => setStep(5)} problem={step4Problem} />
          </div>
        ) : null}

        {step === 5 ? (
          <div>
            <StepHead n="5" title="How many players?" />
            <div className="mt-4 space-y-4">
              <Field label="Number of players" hint="spots on the roster">
                <input className={inp} inputMode="numeric" value={rosterSize} onChange={(e) => { setRosterSize(e.target.value.replace(/[^0-9]/g, "").slice(0, 3)); setOddConfirm(false); }} placeholder="8" />
                {roster < 2 ? null : roster % 2 !== 0 ? (
                  <div className="mt-2 rounded-2xl border-[1.5px] border-amber-300 bg-amber-50 p-3">
                    <p className="text-sm font-black text-amber-900">⚠︎ That&apos;s an odd number of players.</p>
                    <ul className="mt-1.5 list-disc pl-5 text-[13px] text-amber-900">
                      <li>Teams won&apos;t be even - one side plays a person short.</li>
                      <li>Team scoring can get lopsided; best ball &amp; match play expect pairs.</li>
                      <li>You&apos;ll likely add a sub/&quot;ghost&quot; player or someone sits a round.</li>
                    </ul>
                    <label className="mt-2 flex items-start gap-2 text-[13px] font-bold text-amber-900">
                      <input type="checkbox" checked={oddConfirm} onChange={(e) => setOddConfirm(e.target.checked)} className="mt-0.5" />
                      <span>I understand - use an odd number anyway.</span>
                    </label>
                  </div>
                ) : (
                  <p className="mt-1.5 text-[13px] text-slate-400">
                    {`${roster / 2} a side. Partner games need groups of 4 to come out even, so we'll only offer the games that fit your number.`}
                  </p>
                )}
              </Field>
            </div>
            <NavRow onBack={() => setStep(4)} onNext={() => setStep(6)} problem={step5Problem} />
          </div>
        ) : null}

        {step === 6 ? (
          <div>
            <StepHead n="6" title="Courses" />
            <p className="mt-1 text-sm text-slate-500">
              Add each course you&apos;re playing. Rating and slope set everyone&apos;s strokes - they&apos;re on the
              scorecard, or{" "}
              <a href="https://ncrdb.usga.org/" target="_blank" rel="noreferrer" className="font-bold text-fairway-900 underline">
                look them up on the USGA site
              </a>
              . Each hole&apos;s par comes next, in Manage - snap a photo of the scorecard and it fills them in.
            </p>

            <div className="mt-4 rounded-2xl border-[1.5px] border-sand-200 bg-white p-3">
              <p className="text-sm font-bold text-ink">Tournament banner</p>
              <p className="text-xs text-slate-500">The big image at the top of every screen.</p>
              <button
                type="button"
                onClick={() => setHeaderPicking(true)}
                className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold text-fairway-900"
              >
                <ImagePlus size={13} />
                {headerBg
                  ? STOCK_BACKGROUNDS.find((b) => b.id === headerBg)?.title ??
                    "Custom banner"
                  : "Choose a banner background (optional)"}
              </button>
            </div>

            <div className="mt-3 space-y-3">
              {courses.map((c, i) => (
                <div key={i} className="rounded-2xl border-[1.5px] border-sand-200 bg-white p-3">
                  <div className="flex items-center gap-2">
                    <input className="flex-1 rounded-xl border-[1.5px] border-sand-200 px-3 py-2.5 outline-none focus:border-fairway-900" value={c.name} onChange={(e) => setCourses((p) => p.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} placeholder={`Course ${i + 1} name`} />
                    <div className="flex items-center gap-1">
                      <span className="text-xs font-bold text-slate-500">Par</span>
                      <input className="w-14 rounded-xl border-[1.5px] border-sand-200 px-2 py-2.5 text-center outline-none focus:border-fairway-900" inputMode="numeric" value={c.par} onChange={(e) => setCourses((p) => p.map((x, j) => (j === i ? { ...x, par: e.target.value.replace(/[^0-9]/g, "").slice(0, 2) } : x)))} />
                    </div>
                    {courses.length > 1 ? <button aria-label="Remove course" onClick={() => setCourses((p) => p.filter((_, j) => j !== i))} className="tb-tap-target rounded-lg px-2 py-1 text-sm font-bold text-slate-400">✕</button> : null}
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <input className="rounded-xl border-[1.5px] border-sand-200 px-3 py-2 text-sm outline-none focus:border-fairway-900" value={c.tees ?? ""} onChange={(e) => setCourses((p) => p.map((x, j) => (j === i ? { ...x, tees: e.target.value } : x)))} placeholder="Tees (e.g. Blue)" />
                    <input className="rounded-xl border-[1.5px] border-sand-200 px-3 py-2 text-sm outline-none focus:border-fairway-900" inputMode="numeric" value={c.yardage ?? ""} onChange={(e) => setCourses((p) => p.map((x, j) => (j === i ? { ...x, yardage: e.target.value.replace(/[^0-9]/g, "").slice(0, 5) } : x)))} placeholder="Yardage (e.g. 6800)" />
                    <input className="rounded-xl border-[1.5px] border-sand-200 px-3 py-2 text-sm outline-none focus:border-fairway-900" inputMode="decimal" value={c.rating ?? ""} onChange={(e) => setCourses((p) => p.map((x, j) => (j === i ? { ...x, rating: e.target.value.replace(/[^0-9.]/g, "").slice(0, 5) } : x)))} placeholder="Rating (e.g. 72.3)" />
                    <input className="rounded-xl border-[1.5px] border-sand-200 px-3 py-2 text-sm outline-none focus:border-fairway-900" inputMode="numeric" value={c.slope ?? ""} onChange={(e) => setCourses((p) => p.map((x, j) => (j === i ? { ...x, slope: e.target.value.replace(/[^0-9]/g, "").slice(0, 3) } : x)))} placeholder="Slope (e.g. 131)" />
                  </div>
                  {c.name.trim() && (!c.rating || !c.slope) ? (
                    <p className="mt-1 text-[11px] font-bold text-amber-700">
                      No rating or slope yet - strokes will use a standard course (72.0 / 113) until you add them in Manage.
                    </p>
                  ) : (
                    <p className="mt-1 text-[11px] text-slate-400">Tees and yardage are optional.</p>
                  )}
                  <button
                    type="button"
                    onClick={() => setBgPickerIdx(i)}
                    className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold text-fairway-900"
                  >
                    <ImagePlus size={13} />
                    {c.bg
                      ? STOCK_BACKGROUNDS.find((b) => b.id === c.bg)?.title ??
                        "Custom background"
                      : "Add background (optional)"}
                  </button>
                </div>
              ))}
              <button onClick={() => setCourses((p) => [...p, { name: "", par: "72", bg: null }])} className="w-full rounded-2xl border-[1.5px] border-dashed border-sand-200 py-3 text-sm font-bold text-slate-500">+ Add another course</button>
              <p className="text-xs text-slate-400">
                Pick a background per course now from our scene library. Pro
                tournaments can also upload your own course photos.
              </p>
              {realCourses.length === 0 ? <p className="text-sm text-slate-400">You can skip this and add courses later in Manage, but you&apos;ll need at least one before setting up rounds.</p> : null}
            </div>
            <NavRow onBack={() => setStep(5)} onNext={() => setStep(7)} problem={courseProblem} nextLabel={realCourses.length === 0 ? "Skip for now" : "Next"} />
          </div>
        ) : null}

        {step === 7 ? (
          <div>
            <StepHead n="7" title="Rounds" />
            <p className="mt-1 text-sm text-slate-500">Add a round for each day - pick the date, course, format, and tee times. You'll draw the matchups in Manage once your players are in.</p>

            {realCourses.length === 0 ? <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Rounds need a course. Go Back to add one, or tap "I&apos;ll set up rounds later" below and add both in Manage.</div> : null}

            {realCourses.length > 0 ? (
              <div className="mt-4 space-y-3">
                <div className="rounded-2xl border-[1.5px] border-accent/50 bg-accent/10 p-3">
                  <p className="text-[13px] font-black text-ink">Pick a plan</p>
                  <p className="mt-0.5 text-[12px] text-slate-600">One round per trip day, filled in for you. Change any round below, or later in Manage.</p>
                  <div className="mt-2 grid gap-1.5">
                    {(
                      [
                        ["ryder", "Ryder Cup weekend", "Team best ball, then scramble, singles on the last day"],
                        ["points", "Points race", "Individual net every day - the best cards score for their team"],
                        ["casual", "Just play", "Track scores, no points"],
                      ] as const
                    ).map(([k, t, d]) => (
                      <button
                        key={k}
                        type="button"
                        aria-pressed={templateUsed === k}
                        onClick={() => applyTemplate(k)}
                        className={`rounded-xl border-[1.5px] px-3 py-2 text-left ${
                          templateUsed === k ? "border-fairway-900 bg-mint/10" : "border-sand-200 bg-white"
                        }`}
                      >
                        <span className="flex items-center justify-between text-[13px] font-black text-ink">
                          {t}
                          {templateUsed === k ? <span className="text-[11px] text-fairway-900">✓ Using this</span> : null}
                        </span>
                        <span className="block text-[11.5px] font-semibold text-slate-500">{d}</span>
                      </button>
                    ))}
                  </div>
                  <p className="mt-2 text-[11px] font-semibold text-slate-500">
                    Strokes use the official handicap allowance for each game. Side games like skins are added per round in Manage.
                  </p>
                </div>
                {rounds.map((r, i) => {
                  const p = presetById(r.presetId);
                  return (
                    <div key={i} className="rounded-2xl border-[1.5px] border-sand-200 bg-white p-3">
                      <div className="flex items-center justify-between">
                        <span className="font-black text-ink">Round {i + 1}</span>
                        {rounds.length > 1 ? <button aria-label="Remove round" onClick={() => setRounds((pr) => pr.filter((_, j) => j !== i))} className="tb-tap-target text-sm font-bold text-slate-400">✕</button> : null}
                      </div>
                      <div className="mt-2 space-y-2">
                        <div>
                          <span className="mb-1 block text-xs font-bold text-slate-500">Date</span>
                          <input
                            type="date"
                            className={inp}
                            min={startDate || undefined}
                            max={endDate || undefined}
                            value={roundDateFor(r, i)}
                            onChange={(e) => setRounds((pr) => pr.map((x, j) => (j === i ? { ...x, date: e.target.value } : x)))}
                          />
                        </div>
                        <select className={inp} value={r.courseIdx} onChange={(e) => setRounds((pr) => pr.map((x, j) => (j === i ? { ...x, courseIdx: Number(e.target.value) } : x)))}>
                          {realCourses.map((c, ci) => <option key={ci} value={ci}>{c.name.trim() || `Course ${ci + 1}`}</option>)}
                        </select>
                        <select className={inp} value={availableFormats.some((f) => f.id === r.presetId) ? r.presetId : availableFormats[0]?.id} onChange={(e) => changeFormat(i, e.target.value)}>
                          {availableFormats.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
                        </select>
                        <p className="text-[12px] text-slate-400">{p.desc}</p>
                        <div>
                          <div className="mb-1 flex items-baseline justify-between">
                            <span className="text-xs font-bold text-slate-500">Arrival time</span>
                            <span className="text-[11px] text-slate-400">e.g. 8:00 AM</span>
                          </div>
                          <input type="time" className={inp} value={r.arrival} onChange={(e) => setRounds((pr) => pr.map((x, j) => (j === i ? { ...x, arrival: e.target.value } : x)))} />
                        </div>
                        <div className="rounded-xl bg-slate-50 p-2.5">
                          <div className="mb-1 flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-500">Tee times ({r.teeTimes.length})</span>
                            <div className="flex items-center gap-1">
                              <button onClick={() => setRounds((pr) => pr.map((x, j) => (j === i && x.teeTimes.length > 1 ? { ...x, teeTimes: x.teeTimes.slice(0, -1) } : x)))} className="h-7 w-7 rounded-lg bg-white text-sm font-black text-slate-500">−</button>
                              <button onClick={() => setRounds((pr) => pr.map((x, j) => (j === i ? { ...x, teeTimes: [...x.teeTimes, ""] } : x)))} className="h-7 w-7 rounded-lg bg-white text-sm font-black text-slate-500">+</button>
                            </div>
                          </div>
                          <p className="mb-1.5 text-[11px] text-slate-400">Like 8:00 AM. Don&apos;t know yet? Leave them blank - you&apos;ll set them when you make the groups.</p>
                          <div className="space-y-1.5">
                            {r.teeTimes.map((t, ti) => (
                              <input key={ti} type="text" placeholder={staggerTee(ti)} className="w-full rounded-lg border-[1.5px] border-sand-200 bg-white px-3 py-2 text-sm outline-none focus:border-fairway-900" value={t} onChange={(e) => setRounds((pr) => pr.map((x, j) => (j === i ? { ...x, teeTimes: x.teeTimes.map((v, k) => (k === ti ? e.target.value : v)) } : x)))} />
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
                <button onClick={() => setRounds((p) => [...p, newRound()])} className="w-full rounded-2xl border-[1.5px] border-dashed border-sand-200 py-3 text-sm font-bold text-slate-500">+ Add another round</button>
              </div>
            ) : null}

            {error ? <p className="mt-4 text-sm font-bold text-red-600">{error}</p> : null}
            <div className="mt-6 flex items-center gap-2">
              <button onClick={() => setStep(6)} className="rounded-2xl px-4 py-3 text-sm font-bold text-slate-500">Back</button>
              <button onClick={finish} disabled={busy || (setRoundsNow && realCourses.length === 0)} className="flex-1 rounded-2xl bg-accent px-4 py-4 font-black text-ink disabled:opacity-50">{busy ? "Creating…" : "Create tournament"}</button>
            </div>
            <button onClick={() => { setSetRoundsNow(false); finish(); }} disabled={busy} className="mt-2 w-full text-center text-sm font-bold text-slate-500 disabled:opacity-50">I&apos;ll set up rounds later in Manage</button>
          </div>
        ) : null}
      </div>

      <BackgroundPicker
        open={bgPickerIdx !== null}
        onClose={() => setBgPickerIdx(null)}
        value={bgPickerIdx !== null ? courses[bgPickerIdx]?.bg ?? null : null}
        onSelect={(v) =>
          setCourses((p) =>
            p.map((x, j) => (j === bgPickerIdx ? { ...x, bg: v } : x))
          )
        }
        title="Course background"
      />

      <BackgroundPicker
        open={headerPicking}
        onClose={() => setHeaderPicking(false)}
        value={headerBg}
        onSelect={(v) => setHeaderBg(v)}
        title="Tournament banner"
        subtitle="The big image at the top of every screen."
      />
    </AuthShell>
  );
}

function StepHead({ n, title }: { n: string; title: string }) {
  return (
    <div>
      <div className="text-xs font-extrabold uppercase tracking-wide text-fairway-900">Step {n} of 7</div>
      <h1 className="mt-0.5 text-2xl font-black text-ink">{title}</h1>
    </div>
  );
}

/**
 * Back / Next. Next stays tappable: if something's missing it says what,
 * instead of sitting there grey.
 */
function NavRow({
  onBack,
  onNext,
  problem,
  nextDisabled,
  nextLabel = "Next",
  backLabel = "Back",
}: {
  onBack: () => void;
  onNext: () => void;
  problem?: string | null;
  nextDisabled?: boolean;
  nextLabel?: string;
  backLabel?: string;
}) {
  const [shown, setShown] = useState(false);
  return (
    <div className="mt-6">
      {shown && problem ? (
        <p className="mb-2 rounded-xl bg-red-50 px-3 py-2 text-[13px] font-bold text-red-700">{problem}</p>
      ) : null}
      <div className="flex items-center gap-2">
        <button onClick={onBack} className="rounded-2xl px-4 py-3 text-sm font-bold text-slate-500">{backLabel}</button>
        <button
          onClick={() => {
            if (problem) return setShown(true);
            setShown(false);
            onNext();
          }}
          disabled={nextDisabled}
          className="flex-1 rounded-2xl bg-accent px-4 py-4 font-black text-ink disabled:opacity-50"
        >
          {nextLabel}
        </button>
      </div>
    </div>
  );
}

const inp = "w-full rounded-2xl border-[1.5px] border-sand-200 bg-white px-4 py-3.5 text-base outline-none focus:border-fairway-900";

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between">
        <label className="text-xs font-extrabold uppercase tracking-wide text-slate-500">{label}</label>
        {hint ? <span className="text-[11px] text-slate-400">{hint}</span> : null}
      </div>
      {children}
    </div>
  );
}

