// A golfer's career across every TourneyBirdie tournament they've played:
// record, scoring, awards, partners and rivals, and trip-by-trip history.
//
// People are matched on their ACCOUNT. A player row belongs to one
// tournament, so the same person is a different row on every trip.
//
// Pure functions over plain rows, so every number on the profile is tested.

export type PTrip = {
  id: string;
  name: string;
  dates: string;
  location: string;
  /** "A" | "B" | "T" once the trip is decided, else null. */
  winner: string | null;
  finalA: number | null;
  finalB: number | null;
  /** First round date (yyyy-mm-dd), for ordering. */
  startDate: string | null;
  /** Every round closed (the trip is over even if no result was recorded). */
  finished?: boolean;
  /** No round has started yet. */
  upcoming?: boolean;
};

export type PTeam = { tripId: string; code: string; name: string };

/** One of the subject's player rows (one per trip). */
export type PMe = { id: string; tripId: string; team: string | null; handicapIndex: number | null };

/** Anyone who shared a match with the subject. */
export type PPerson = { id: string; tripId: string; accountId: string | null; name: string };

export type PMatch = {
  id: string;
  tripId: string;
  roundId: string;
  points: number;
  /** "A" | "B" | "T" | null (never resolved). */
  result: string | null;
  aPlayers: string[];
  bPlayers: string[];
};

export type PRound = {
  id: string;
  tripId: string;
  title: string;
  courseId: string | null;
  courseName: string;
  holesCount: number;
  nine: "front" | "back" | null;
  date: string | null;
  finished: boolean;
};

export type PHole = { roundId: string; hole: number; strokes: number };
export type PPar = { courseId: string; hole: number; par: number };
export type PTotal = { roundId: string; gross: number };
export type PResult = { roundId: string; netToPar: number | null; share: number; stableford: number | null; skins: number };
export type PAward = { roundId: string; tripId: string; title: string };

export type ProfileInput = {
  trips: PTrip[];
  teams: PTeam[];
  me: PMe[];
  people: PPerson[];
  matches: PMatch[];
  rounds: PRound[];
  holes: PHole[];
  pars: PPar[];
  totals: PTotal[];
  results: PResult[];
  awards: PAward[];
};

export type Record3 = { w: number; l: number; h: number };

export type PersonLine = { accountId: string; name: string; meetings: number } & Record3;

export type TripLine = {
  tripId: string;
  name: string;
  dates: string;
  location: string;
  teamName: string | null;
  team: string | null;
  /** How the trip went for the subject's team. */
  outcome: "won" | "lost" | "tied" | "in_progress" | "finished" | "upcoming";
  /** Final score from the subject's side, e.g. "9 - 6". */
  score: string | null;
  record: Record3;
  points: number;
  bestGross: number | null;
  awards: number;
};

export type RoundLine = {
  roundId: string;
  tripId: string;
  tripName: string;
  title: string;
  courseName: string;
  date: string | null;
  holes: number;
  gross: number;
  toPar: number;
  netToPar: number | null;
};

export type ProfileStats = {
  summary: {
    trips: number;
    trophies: number;
    record: Record3;
    /** Wins plus half the halves, over decided matches. Null with none played. */
    winPct: number | null;
    points: number;
    rounds: number;
    holes: number;
  };
  scoring: {
    /** Average gross over complete 18-hole cards. */
    average18: number | null;
    best18: number | null;
    bestNetToPar: number | null;
    eagles: number;
    birdies: number;
    pars: number;
    bogeys: number;
    doublesPlus: number;
    snowmen: number;
    aces: number;
    par3: number | null;
    par4: number | null;
    par5: number | null;
    /** Birdies or better per 18 holes. */
    birdiesPer18: number | null;
    /** Share of holes at par or better, 0..1. */
    parOrBetter: number | null;
    skins: number;
  };
  awards: { title: string; count: number }[];
  bestPartner: PersonLine | null;
  nemesis: PersonLine | null;
  favoriteVictim: PersonLine | null;
  /** Head to head against everyone they've faced, by account. */
  h2h: PersonLine[];
  trips: TripLine[];
  recent: RoundLine[];
};

const r1 = (x: number) => Math.round(x * 10) / 10;
const add = (r: Record3, o: "w" | "l" | "h") => ({ ...r, [o]: r[o] + 1 });

export function computeProfile(input: ProfileInput): ProfileStats {
  const mine = new Set(input.me.map((m) => m.id));
  const person = new Map(input.people.map((p) => [p.id, p]));
  const parOf = new Map(input.pars.map((p) => [`${p.courseId}|${p.hole}`, p.par]));
  const roundOf = new Map(input.rounds.map((r) => [r.id, r]));
  const tripOf = new Map(input.trips.map((t) => [t.id, t]));

  // ---- matches: record, points, partners, opponents
  let record: Record3 = { w: 0, l: 0, h: 0 };
  let points = 0;
  const perTrip = new Map<string, { record: Record3; points: number }>();
  const partners = new Map<string, PersonLine>();
  const opponents = new Map<string, PersonLine>();
  const bump = (map: Map<string, PersonLine>, pid: string, o: "w" | "l" | "h") => {
    const p = person.get(pid);
    if (!p?.accountId) return; // no account: can't follow them across trips
    const cur = map.get(p.accountId) ?? { accountId: p.accountId, name: p.name, meetings: 0, w: 0, l: 0, h: 0 };
    map.set(p.accountId, { ...cur, name: p.name, meetings: cur.meetings + 1, [o]: cur[o] + 1 });
  };
  for (const m of input.matches) {
    const side = m.aPlayers.some((id) => mine.has(id)) ? "A" : m.bPlayers.some((id) => mine.has(id)) ? "B" : null;
    if (!side || !m.result) continue;
    const o: "w" | "l" | "h" = m.result === "T" ? "h" : m.result === side ? "w" : "l";
    record = add(record, o);
    const pts = o === "w" ? m.points : o === "h" ? m.points / 2 : 0;
    points += pts;
    const t = perTrip.get(m.tripId) ?? { record: { w: 0, l: 0, h: 0 }, points: 0 };
    perTrip.set(m.tripId, { record: add(t.record, o), points: t.points + pts });
    const mySide = side === "A" ? m.aPlayers : m.bPlayers;
    const theirs = side === "A" ? m.bPlayers : m.aPlayers;
    for (const pid of mySide) if (!mine.has(pid)) bump(partners, pid, o);
    for (const pid of theirs) bump(opponents, pid, o);
  }
  // Individual games (net, Stableford, skins) add their points too.
  for (const r of input.results) {
    const round = roundOf.get(r.roundId);
    points += r.share;
    if (round) {
      const t = perTrip.get(round.tripId) ?? { record: { w: 0, l: 0, h: 0 }, points: 0 };
      perTrip.set(round.tripId, { ...t, points: t.points + r.share });
    }
  }
  const decided = record.w + record.l + record.h;

  // ---- scoring, from hole-by-hole cards first, then totals
  const byRound = new Map<string, PHole[]>();
  for (const h of input.holes) {
    const arr = byRound.get(h.roundId) ?? [];
    arr.push(h);
    byRound.set(h.roundId, arr);
  }
  let eagles = 0;
  let birdies = 0;
  let pars = 0;
  let bogeys = 0;
  let doublesPlus = 0;
  let snowmen = 0;
  let aces = 0;
  let holesWithPar = 0;
  const parSums: Record<3 | 4 | 5, { n: number; s: number }> = { 3: { n: 0, s: 0 }, 4: { n: 0, s: 0 }, 5: { n: 0, s: 0 } };
  const cards: { roundId: string; gross: number; par: number; holes: number }[] = [];
  for (const [roundId, list] of byRound) {
    const round = roundOf.get(roundId);
    if (!round) continue;
    const seen = new Map<number, number>();
    for (const h of list) seen.set(h.hole, h.strokes);
    let gross = 0;
    let par = 0;
    let parsKnown = true;
    for (const [hole, strokes] of seen) {
      gross += strokes;
      if (strokes >= 8) snowmen += 1;
      if (strokes === 1) aces += 1;
      const p = round.courseId ? parOf.get(`${round.courseId}|${hole}`) : undefined;
      if (p == null) {
        parsKnown = false;
        continue;
      }
      par += p;
      holesWithPar += 1;
      const d = strokes - p;
      if (d <= -2) eagles += 1;
      else if (d === -1) birdies += 1;
      else if (d === 0) pars += 1;
      else if (d === 1) bogeys += 1;
      else doublesPlus += 1;
      if (p === 3 || p === 4 || p === 5) {
        parSums[p].n += 1;
        parSums[p].s += strokes;
      }
    }
    const needed = round.holesCount === 9 ? 9 : 18;
    if (seen.size >= needed && parsKnown) cards.push({ roundId, gross, par, holes: needed });
  }
  // Basic tournaments: a single total per round.
  for (const t of input.totals) {
    if (byRound.has(t.roundId)) continue;
    const round = roundOf.get(t.roundId);
    if (!round || !t.gross) continue;
    const holes = round.holesCount === 9 ? 9 : 18;
    cards.push({ roundId: t.roundId, gross: t.gross, par: NaN, holes });
  }
  const full = cards.filter((c) => c.holes === 18);
  const holesPlayed = [...byRound.values()].reduce((n, l) => n + new Set(l.map((h) => h.hole)).size, 0) + input.totals.filter((t) => !byRound.has(t.roundId) && t.gross).reduce((n, t) => n + (roundOf.get(t.roundId)?.holesCount === 9 ? 9 : 18), 0);
  const netBest = input.results.filter((r) => r.netToPar != null).map((r) => r.netToPar as number);
  const avg = (o: { n: number; s: number }) => (o.n ? r1(o.s / o.n) : null);

  // ---- awards
  const awardCount = new Map<string, number>();
  for (const a of input.awards) awardCount.set(a.title, (awardCount.get(a.title) ?? 0) + 1);
  const awardsPerTrip = new Map<string, number>();
  for (const a of input.awards) awardsPerTrip.set(a.tripId, (awardsPerTrip.get(a.tripId) ?? 0) + 1);

  // ---- trips
  const teamName = (tripId: string, code: string | null) => input.teams.find((t) => t.tripId === tripId && t.code === code)?.name ?? null;
  const tripLines: TripLine[] = input.me
    .map((me) => {
      const t = tripOf.get(me.tripId);
      if (!t) return null;
      const side = me.team;
      const outcome: TripLine["outcome"] = t.winner
        ? t.winner === "T"
          ? "tied"
          : t.winner === side
          ? "won"
          : "lost"
        : t.finished
        ? "finished"
        : t.upcoming
        ? "upcoming"
        : "in_progress";
      const mineScore = side === "A" ? t.finalA : side === "B" ? t.finalB : null;
      const theirScore = side === "A" ? t.finalB : side === "B" ? t.finalA : null;
      const tripCards = cards.filter((c) => c.holes === 18 && roundOf.get(c.roundId)?.tripId === t.id);
      const pt = perTrip.get(t.id);
      return {
        tripId: t.id,
        name: t.name,
        dates: t.dates,
        location: t.location,
        teamName: teamName(t.id, side),
        team: side,
        outcome,
        score: t.winner && mineScore != null && theirScore != null ? `${fmt(mineScore)} - ${fmt(theirScore)}` : null,
        record: pt?.record ?? { w: 0, l: 0, h: 0 },
        points: r1(pt?.points ?? 0),
        bestGross: tripCards.length ? Math.min(...tripCards.map((c) => c.gross)) : null,
        awards: awardsPerTrip.get(t.id) ?? 0,
      } satisfies TripLine;
    })
    .filter((x): x is TripLine => !!x)
    // Newest first.
    .sort((a, b) => (tripOf.get(b.tripId)?.startDate ?? "").localeCompare(tripOf.get(a.tripId)?.startDate ?? ""));

  // ---- recent rounds
  const recent: RoundLine[] = cards
    .map((c) => {
      const round = roundOf.get(c.roundId)!;
      const res = input.results.find((r) => r.roundId === c.roundId);
      return {
        roundId: c.roundId,
        tripId: round.tripId,
        tripName: tripOf.get(round.tripId)?.name ?? "",
        title: round.title,
        courseName: round.courseName,
        date: round.date,
        holes: c.holes,
        gross: c.gross,
        toPar: Number.isNaN(c.par) ? NaN : c.gross - c.par,
        netToPar: res?.netToPar ?? null,
      };
    })
    .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))
    .slice(0, 6);

  const h2h = [...opponents.values()].sort((a, b) => b.meetings - a.meetings || a.name.localeCompare(b.name));
  const partnerList = [...partners.values()];
  const bestPartner =
    partnerList.sort((a, b) => b.meetings - a.meetings || b.w - a.w || a.name.localeCompare(b.name))[0] ?? null;
  const nemesis = h2h.filter((x) => x.l > x.w).sort((a, b) => b.l - b.w - (a.l - a.w) || b.l - a.l)[0] ?? null;
  const favoriteVictim = h2h.filter((x) => x.w > x.l).sort((a, b) => b.w - b.l - (a.w - a.l) || b.w - a.w)[0] ?? null;

  return {
    summary: {
      trips: input.me.length,
      trophies: tripLines.filter((t) => t.outcome === "won").length,
      record,
      winPct: decided ? Math.round(((record.w + record.h / 2) / decided) * 100) : null,
      points: r1(points),
      rounds: cards.length,
      holes: holesPlayed,
    },
    scoring: {
      average18: full.length ? r1(full.reduce((s, c) => s + c.gross, 0) / full.length) : null,
      best18: full.length ? Math.min(...full.map((c) => c.gross)) : null,
      bestNetToPar: netBest.length ? Math.min(...netBest) : null,
      eagles,
      birdies,
      pars,
      bogeys,
      doublesPlus,
      snowmen,
      aces,
      par3: avg(parSums[3]),
      par4: avg(parSums[4]),
      par5: avg(parSums[5]),
      birdiesPer18: holesWithPar ? r1(((eagles + birdies) / holesWithPar) * 18) : null,
      parOrBetter: holesWithPar ? (eagles + birdies + pars) / holesWithPar : null,
      skins: input.results.reduce((s, r) => s + (r.skins || 0), 0),
    },
    awards: [...awardCount.entries()].map(([title, count]) => ({ title, count })).sort((a, b) => b.count - a.count || a.title.localeCompare(b.title)),
    bestPartner,
    nemesis,
    favoriteVictim,
    h2h,
    trips: tripLines,
    recent,
  };
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}
