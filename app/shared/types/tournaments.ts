/**
 * Wire contracts of the tournament pages: the seedings view
 * (`GET /api/tournaments/:id/seedings`) and resolved bracket participants.
 */

/**
 * Seed entry representing a robot's seeding in a tournament bracket
 */
export interface SeedEntry {
  seed: number;       // 1-based seed number
  robotId: number;
  robotName: string;
  elo: number;
  eliminated: boolean; // true if robot has lost a match
}

export interface ResolvedParticipant {
  id: number;
  displayName: string;
  leagueTier: string;
  elo: number;
  ownerId: number;
  ownerStableName?: string;
  members?: { robotId: number; robotName: string; elo: number }[];
}

// ─── `GET /api/tournaments/overview` (/tournaments page, dashboard card) ───

export type TournamentKind = 'robot' | 'team_2v2' | 'team_3v3';

/** One of the player's robots (1v1) or teams (2v2/3v3) in a running tournament. */
export interface TournamentEntry {
  id: number;
  name: string;
  /** `in`: still in the bracket; `bye`: still in, no opponent this round; `out`: knocked out. */
  status: 'in' | 'bye' | 'out';
  /** `in` only: the current round's opponent; null until it is drawn. */
  nextOpponent: string | null;
  /** `out` only: the round it lost or forfeited. */
  eliminatedInRound: number | null;
}

export interface RunningTournament {
  id: number;
  name: string;
  participantType: TournamentKind;
  status: 'active' | 'pending';
  /** The next round to be played. */
  currentRound: number;
  maxRounds: number;
  totalParticipants: number;
  /** The player's entries: still in first, in bracket order. */
  entries: TournamentEntry[];
  /** 1v1 only: the player's robots that are not in this bracket. */
  notEntered: Array<{ id: number; name: string }>;
}

export interface CompletedTournament {
  id: number;
  name: string;
  participantType: TournamentKind;
  totalParticipants: number;
  completedAt: string | null;
  /** The winning robot (1v1) or team; null when the bracket ended without one. */
  champion: { id: number; name: string; stable: { id: number; name: string } | null } | null;
}

/** This season's tournaments from the player's side (tournaments are cleared at rollover). */
export interface PlayerTournamentOverview {
  running: RunningTournament[];
  /** Newest first. */
  completed: CompletedTournament[];
}
