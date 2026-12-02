/**
 * TeamBattleCard: members, one line per event (tier and record, or who still
 * needs booking) and locking while a battle is scheduled.
 *
 * A scheduled battle locks the line-up (replace member, disband) but a 2v2 team
 * may still swap Active and Reserve: same two robots, only the order changes.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import TeamBattleCard from '../TeamBattleCard';
import type { TeamBattle, TeamBattleMember } from '../../../utils/teamBattleApi';

const ALL_2V2 = ['league_2v2', 'tag_team', 'tournament_2v2'];

function member(id: number, slotIndex: number, name: string, events: string[] = ALL_2V2, hp = 100): TeamBattleMember {
  return {
    id,
    teamId: 1,
    robotId: id * 10,
    slotIndex,
    robot: {
      id: id * 10, name, elo: 1200, currentHP: hp, maxHP: 100, currentShield: 10, maxShield: 10,
      loadoutType: 'single', mainWeaponId: 1, offhandWeaponId: null,
      subscriptions: events.map((eventType) => ({ eventType, status: 'active' })),
    },
  };
}

function team(overrides: Partial<TeamBattle> = {}): TeamBattle {
  return {
    id: 1, stableId: 1, teamSize: 2, teamName: 'Iron Duo',
    teamLp: 42, teamLeague: 'silver', teamLeagueId: 'silver_1', cyclesInLeague: 0,
    totalLeagueWins: 5, totalLeagueLosses: 3, totalLeagueDraws: 1,
    tagTeamLp: null, tagTeamLeague: null, tagTeamLeagueId: null,
    totalTagTeamWins: 0, totalTagTeamLosses: 0, totalTagTeamDraws: 0,
    createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-01T00:00:00.000Z',
    members: [member(1, 0, 'Alpha'), member(2, 1, 'Bravo')],
    isLockedForBattle: false,
    ...overrides,
  };
}

function renderCard(t: TeamBattle, onSwapPositions = vi.fn()) {
  render(
    <MemoryRouter>
      <TeamBattleCard team={t} onDisband={vi.fn()} onRename={vi.fn()} onSwap={vi.fn()} onSwapPositions={onSwapPositions} />
    </MemoryRouter>,
  );
  return onSwapPositions;
}

describe('TeamBattleCard', () => {
  it('lists Active and Reserve, the combined ELO and one line per event', () => {
    renderCard(team({ members: [member(1, 0, 'Alpha', ALL_2V2, 40), member(2, 1, 'Bravo')] }));

    expect(screen.getByText('Active').nextSibling).toHaveTextContent('Alpha');
    expect(screen.getByText('Reserve').nextSibling).toHaveTextContent('Bravo');
    expect(screen.getAllByText('2,400').length).toBeGreaterThan(0);
    expect(screen.getAllByTitle('Needs repair')).toHaveLength(1);

    const events = within(screen.getByRole('list', { name: 'Events' })).getAllByRole('listitem');
    expect(events.map((e) => e.textContent)).toEqual([
      '2v2 LeagueSilver5–3–1 · 42 LP',
      'Tag TeamUnranked0–0–0 · — LP',
      '2v2 TournamentBooked',
    ]);
    expect(screen.queryByRole('link', { name: 'Booking Office' })).not.toBeInTheDocument();
  });

  it('names the members still to book and links the Booking Office', () => {
    renderCard(team({ members: [member(1, 0, 'Alpha', ['league_2v2']), member(2, 1, 'Bravo', [])] }));

    const events = within(screen.getByRole('list', { name: 'Events' })).getAllByRole('listitem');
    expect(events[0]).toHaveTextContent('Not booked: Bravo');
    expect(events[1]).toHaveTextContent('No member booked');
    expect(screen.getByRole('link', { name: 'Booking Office' })).toHaveAttribute('href', '/booking-office');
  });

  it('shows 3v3 slots and no Tag Team or swap', () => {
    const three = ['league_3v3', 'tournament_3v3'];
    renderCard(team({ teamSize: 3, members: [member(1, 0, 'A', three), member(2, 1, 'B', three), member(3, 2, 'C', three)] }));

    expect(screen.getByText('Slot 3')).toBeInTheDocument();
    expect(screen.queryByText('Tag Team')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Swap Active \/ Reserve/ })).not.toBeInTheDocument();
  });

  it('keeps Swap Active / Reserve enabled but locks replacing members and disbanding while a battle is scheduled', () => {
    const onSwapPositions = renderCard(team({ isLockedForBattle: true }));

    const swap = screen.getByRole('button', { name: /Swap Active \/ Reserve/ });
    expect(swap).toBeEnabled();
    fireEvent.click(swap);
    expect(onSwapPositions).toHaveBeenCalledTimes(1);

    for (const replace of screen.getAllByTitle('Cannot replace a member while a battle is scheduled')) {
      expect(replace).toBeDisabled();
    }
    expect(screen.getByTitle('Cannot disband while battle is scheduled')).toBeDisabled();
    expect(screen.getByText(/Members locked — battle scheduled\. You can still swap Active and Reserve\./)).toBeInTheDocument();
  });

  it('shows no lock notice when nothing is scheduled', () => {
    renderCard(team());
    expect(screen.queryByText(/Members locked/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Swap Active \/ Reserve/ })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Replace Alpha' })).toBeEnabled();
  });
});
