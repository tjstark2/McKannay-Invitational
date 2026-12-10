export type TeamId = "A" | "B";
export type Winner = TeamId | "T" | null;

export type Screen =
  | "overview"
  | "tournament"
  | "schedule"
  | "scoreboard"
  | "leaderboard"
  | "addScore"
  | "players"
  | "playerProfile"
  | "teams"
  | "teamDetail"
  | "matchCenter"
  | "matchDetail"
  | "rules"
  | "admin"
  | "more"
  | "clubhouse"
  | "courseDetail"
  | "trip";

export type RoundFormat =
  | "best_ball"
  | "match_play"
  | "net_score"
  | "casual"
  | "scramble"
  | "alternate_shot"
  | "stableford"
  | "shamble";

export type Trip = {
  id: string;
  name: string;
  location: string;
  state: string;
  dates: string;
  joinCode: string;
  seriesId: string | null;
  lodgingName: string;
  logisticsNotes?: string;
  lodgingAddress: string;
  totalPoints: number;
  winningNumber: number;
  retainNumber: number;
  defendingTeam: TeamId | null;
  /** Who won the playoff hole when the trip finished level. Null until played. */
  playoffWinner?: TeamId | null;
  defaultFormat: string | null;
  rosterSize: number;
  isPro: boolean;
  scoringMode?: "basic_918" | "hole_by_hole";
  wrappedAt?: string | null;
  headerBackground: string | null;
};

export type Team = {
  id: TeamId;
  name: string;
  color: "red" | "blue";
};

export type Player = {
  id: string;
  name: string;
  team: TeamId;
  handicapIndex: number;
  /** False when no handicap has been set (the raw column is null); the 0 in
   *  handicapIndex is a fallback, not a real scratch handicap. */
  hasHandicap?: boolean;
  isCaptain?: boolean;
  avatarEmoji?: string;
  accountId?: string;
  avatarId?: string; // chosen bird (from the account profile), shown everywhere
  frameId?: string | null; // equipped border ring
  nameplateId?: string | null; // equipped nameplate
};

export type Course = {
  id: string;
  name: string;
  location: string;
  address: string;
  par: number;
  rating: number;
  slope: number;
  teeName: string;
  yardage: number | null;
  imageUrl: string;
  notes: string;
};

export type TeeTime = {
  id: string;
  time: string;
  players: string[];
};

export type Round = {
  id: string;
  roundNumber: number;
  title: string;
  dateLabel: string;
  courseId: string;
  format: RoundFormat;
  groupSize: number | null;
  pointsAvailable: number;
  arrivalTime: string;
  teeTimes: TeeTime[];
  roundDate?: string | null; // scheduled calendar date (yyyy-mm-dd)
  startedAt?: string | null; // owner opened the round (gates scoring)
  finishedAt?: string | null; // owner finished the round (concludes voting)
  firstScoreAt?: string | null; // first score logged
  /** Latest score entered. Set by the database; the engine closes the round 3h after it. */
  lastScoreAt?: string | null;
  /** Team points the engine recorded when the round closed (null = not recorded). */
  recorded?: { a: number; b: number } | null;
  /** The tournament scores hole by hole (so the engine owns this round's result). */
  holeByHole?: boolean;
  /**
   * Each player's handicap for this round, from their own tees and their tee
   * time's game - the engine's maths. Used by totals-only (basic) scoring and
   * the matchup draws.
   */
  handicaps?: Record<string, { ch: number; pct: number; ph: number }>;
  /** Each tee time's game, by player: format and allowance. */
  gameOf?: Record<string, { format: string; pct: number }>;
  /** 18, or 9 for a nine-hole round. */
  holesCount?: 9 | 18;
  /** The tees the round is played from (name, rating, slope, yardage), when set. */
  tee?: { name: string; rating: number | null; slope: number | null; yardage: number | null } | null;
};

export type ManualMatchResult = Winner;

export type Match = {
  id: string;
  roundId: string;
  label: string;
  aPlayers: string[];
  bPlayers: string[];
  points: number;
  manualResult?: ManualMatchResult;
  /** "Won 3&2", "Halved", "Won by 2" - recorded when the round closed. */
  resultLabel?: string | null;
  /** "engine" (from the scores) or "manual" (an organizer's call). */
  resultSource?: "engine" | "manual" | null;
};

/** A player's recorded result for one round. */
export type RoundResultRow = {
  roundId: string;
  playerId: string;
  gross: number | null;
  net: number | null;
  netToPar: number | null;
  courseHandicap: number | null;
  playingHandicap: number | null;
  /** Team points this player earned in individual games (net / Stableford share, skins). */
  share: number;
  place: number | null;
  /** Stableford points, when the round had a Stableford game. */
  stableford?: number | null;
  /** Skins won, when the round had skins. */
  skins?: number;
};

export type GroupScore = {
  matchId: string;
  side: "A" | "B";
  frontNineScore?: number;
  grossScore?: number;
};

export type ScoreEntry = {
  roundId: string;
  playerId: string;
  frontNineScore?: number;
  grossScore?: number;
  /** Account that saved it last; null on rows from before this existed. */
  enteredBy?: string | null;
};

export type ScoringSettings = {
  bestBallHandicapAllowance: number;
  singlesHandicapAllowance: number;
  netScoreHandicapAllowance: number;
  netScorePointsOverride?: number | null;
  /** Max score per hole: "double_par" (default), "net_double_bogey" or "none". */
  maxScore?: "double_par" | "net_double_bogey" | "none";
};

export type MatchResult = {
  status: "open" | "final";
  winner: Winner;
  label: string;
  aNet?: number;
  bNet?: number;
  waitingOn: string[];
  isManual?: boolean;
};

export type LeaderboardRow = {
  player: Player;
  roundsPlayed: number;
  pointsWon: number;
  totalNetToPar: number;
  averageNetToPar: number | null;
  /** Their lowest single-round net to par, and which round. */
  bestRound?: { roundId: string; netToPar: number } | null;
};

export type TeamSummary = {
  teamId: TeamId;
  teamName: string;
  playerCount: number;
  averageHandicap: number;
  totalHandicap: number;
  points: number;
  completedMatches: number;
};

export type Vote = {
  roundId: string;
  awardKey: string;
  voterAccount: string;
  nomineePlayer: string;
};

export type TripState = {
  trip: Trip;
  teams: Team[];
  players: Player[];
  courses: Course[];
  rounds: Round[];
  matches: Match[];
  scores: ScoreEntry[];
  groupScores: GroupScore[];
  scoringSettings: ScoringSettings;
  currentRoundId: string;
  votingEnabled: boolean; // owner/admin toggle (effective only on Pro trips)
  votes: Vote[];
  seenRounds: string[]; // round ids whose results this user has already seen
  /** Recorded per-player results for closed rounds (hole by hole). */
  roundResults?: RoundResultRow[];
};
export type TripPhoto = {
  id: string;
  tripId: string;
  userId: string;
  storagePath: string;
  caption: string | null;
  width: number | null;
  height: number | null;
  createdAt: string;
};

export type TripMessage = {
  id: string;
  tripId: string;
  userId: string;
  body: string;
  createdAt: string;
  /** 'chat' is a person talking; 'callout' is an automatic scoring moment. */
  kind?: "chat" | "callout";
  /** Which round a callout came from, so the Feed can group by round. */
  roundId?: string | null;
  hole?: number | null;
  /** Set when this is a comment hanging under a feed moment. */
  parentId?: string | null;
  /** Set when the author changed the text after sending. */
  editedAt?: string | null;
  /** Set when deleted. The text is wiped on the server; show a placeholder. */
  deletedAt?: string | null;
};

export type TripMessageReaction = {
  messageId: string;
  userId: string;
  emoji: string;
};

export type PhotoReaction = {
  photoId: string;
  userId: string;
  emoji: string;
};

export type PhotoComment = {
  id: string;
  photoId: string;
  userId: string;
  body: string;
  createdAt: string;
};
