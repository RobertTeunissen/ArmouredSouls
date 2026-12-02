import { api } from './api';
import type { TournamentMatchWithRobots } from './bracketUtils';
import type { PlayerTournamentOverview, ResolvedParticipant, SeedEntry } from '@shared/types';

// Types

export type ParticipantType = 'robot' | 'team_2v2' | 'team_3v3';

export interface Tournament {
  id: number;
  name: string;
  tournamentType: string;
  participantType: ParticipantType;
  status: 'pending' | 'active' | 'completed';
  currentRound: number;
  maxRounds: number;
  totalParticipants: number;
  winnerId: number | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  winner?: {
    id: number;
    name: string;
    user?: { id: number; username: string; stableName: string | null };
  };
}

export interface TournamentDetails extends Tournament {
  matches: TournamentMatchWithRobots[];
  currentRoundMatches: TournamentMatchWithRobots[];
  participantCount: number;
  seedings: SeedEntry[];
  resolvedParticipants?: Record<number, ResolvedParticipant>;
}

// API Functions

/**
 * This season's tournaments from the player's side: running ones with the
 * player's entries resolved, completed ones with their champion.
 */
export const getTournamentOverview = (signal?: AbortSignal): Promise<PlayerTournamentOverview> =>
  api.get<PlayerTournamentOverview>('/api/tournaments/overview', signal ? { signal } : undefined);

/**
 * Get tournament details by ID (public endpoint for all authenticated users)
 */
export const getTournamentDetails = async (
  tournamentId: number,
  signal?: AbortSignal,
): Promise<{ tournament: TournamentDetails; seedings: SeedEntry[] }> => {
  type DetailsResponse = { tournament: Tournament & { matches?: TournamentMatchWithRobots[]; resolvedParticipants?: Record<number, ResolvedParticipant> }; seedings: SeedEntry[] };
  const url = `/api/tournaments/${tournamentId}`;
  const data = signal ? await api.get<DetailsResponse>(url, { signal }) : await api.get<DetailsResponse>(url);

  // Backend returns tournament and seedings
  const { tournament, seedings = [] } = data;
  return {
    tournament: {
      ...tournament,
      currentRoundMatches: tournament.matches?.filter((m: TournamentMatchWithRobots) => m.round === tournament.currentRound) || [],
      participantCount: tournament.totalParticipants,
      seedings,
      resolvedParticipants: tournament.resolvedParticipants,
    } as TournamentDetails,
    seedings,
  };
};
