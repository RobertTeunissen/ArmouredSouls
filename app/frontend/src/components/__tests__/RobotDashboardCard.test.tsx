import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import RobotDashboardCard, { type OwnerCardRobot, type PublicCardRobot } from '../RobotDashboardCard';
import { workshopPath } from '../../utils/robotRoutes';
import type { PublicRobotStanding, RecentResult } from '@shared/types';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return { ...actual, useNavigate: () => mockNavigate };
});

function ownerRobot(overrides: Partial<OwnerCardRobot> = {}): OwnerCardRobot {
  return {
    id: 42,
    name: 'IronClaw',
    imageUrl: null,
    elo: 1500,
    currentHP: 100,
    maxHP: 100,
    loadoutType: 'single',
    mainWeaponId: 7,
    offhandWeaponId: null,
    mainWeapon: { weapon: { name: 'Laser Blade' } },
    offhandWeapon: null,
    ...overrides,
  };
}

const PUBLIC_ROBOT: PublicCardRobot = { id: 42, name: 'IronClaw', imageUrl: null, elo: 1500, fame: 750 };

const STANDINGS: PublicRobotStanding[] = [
  { mode: 'league_1v1', tier: 'gold', leaguePoints: 40, wins: 5, losses: 2, draws: 0, totalMatches: null, teamName: null, teamId: null, leagueInstanceId: 'gold_1' },
  { mode: 'koth', tier: 'silver', leaguePoints: 12, wins: 1, losses: 0, draws: 0, totalMatches: 4, teamName: null, teamId: null, leagueInstanceId: 'silver_1' },
];

function result(battleId: number, battleType: string, outcome: 'win' | 'loss' | null, placement: number | null): RecentResult {
  return {
    battleId, battleType, tier: 'gold', tournamentRound: null, createdAt: '2026-12-01T10:00:00Z',
    entries: [{ robotId: 42, robotName: 'IronClaw', outcome, placement, eloChange: 0 }],
  };
}
const FORM = [result(3, 'league_1v1', 'win', null), result(2, 'koth', null, 1), result(1, 'league_1v1', 'loss', null)];

function renderOwner(robot: OwnerCardRobot, standings = STANDINGS, form: RecentResult[] = FORM) {
  return render(<MemoryRouter><RobotDashboardCard robot={robot} standings={standings} form={form} /></MemoryRouter>);
}

function renderPublic() {
  return render(<MemoryRouter><RobotDashboardCard variant="public" robot={PUBLIC_ROBOT} standings={STANDINGS} form={FORM} /></MemoryRouter>);
}

describe('RobotDashboardCard', () => {
  beforeEach(() => vi.clearAllMocks());

  describe('shared content', () => {
    it.each([['owner', () => renderOwner(ownerRobot())], ['public', renderPublic]] as const)('%s: shows ELO, the tier per mode and the last battles', (_, renderIt) => {
      renderIt();
      expect(screen.getByText('1,500')).toBeInTheDocument();
      expect(screen.getByRole('img', { name: /^League 1v1: Gold/ })).toBeInTheDocument();
      expect(screen.getByRole('img', { name: /^King of the Hill: Silver, 1 first place in 4/ })).toBeInTheDocument();
      expect(screen.getByRole('img', { name: 'League 2v2: not played' })).toBeInTheDocument();
      expect(screen.getByText('Last 3')).toBeInTheDocument();
      expect(screen.getByRole('list', { name: 'Recent results, newest first' }).textContent).toBe('Win1stLoss');
    });

    it('says when the robot has not fought yet', () => {
      renderOwner(ownerRobot(), [], []);
      expect(screen.getByText('no battles yet')).toBeInTheDocument();
    });
  });

  describe('owner variant', () => {
    it('shows no status line for a ready, undamaged robot', () => {
      renderOwner(ownerRobot());
      expect(screen.queryByText(/Not battle ready/)).not.toBeInTheDocument();
      expect(screen.queryByText(/Needs repair/)).not.toBeInTheDocument();
    });

    it('names what is missing with the shared loadout rule', () => {
      renderOwner(ownerRobot({ loadoutType: 'weapon_shield', offhandWeaponId: null }));
      expect(screen.getByText('⚠ Not battle ready: no shield equipped')).toBeInTheDocument();
    });

    it('says a damaged robot needs repair', () => {
      renderOwner(ownerRobot({ currentHP: 40 }));
      expect(screen.getByText('🔧 Needs repair')).toBeInTheDocument();
      // Damage alone does not make a robot unready: automatic repair runs before every battle.
      expect(screen.queryByText(/Not battle ready/)).not.toBeInTheDocument();
    });

    it('lists the loadout', () => {
      renderOwner(ownerRobot({ loadoutType: 'weapon_shield', offhandWeaponId: 8, offhandWeapon: { weapon: { name: 'Combat Shield' } } }));
      expect(screen.getByText('Laser Blade + Combat Shield')).toBeInTheDocument();
    });

    it('opens the Workshop on click and keyboard', async () => {
      renderOwner(ownerRobot());
      const card = screen.getByRole('link', { name: 'IronClaw, open in the Workshop' });
      await userEvent.click(card);
      card.focus();
      await userEvent.keyboard('{Enter}');
      expect(mockNavigate).toHaveBeenCalledTimes(2);
      expect(mockNavigate).toHaveBeenLastCalledWith(workshopPath(42));
    });
  });

  describe('public variant', () => {
    it('shows fame and no owner-only information', () => {
      renderPublic();
      expect(screen.getByText('750')).toBeInTheDocument();
      expect(screen.queryByText(/Needs repair|Not battle ready|Laser Blade/)).not.toBeInTheDocument();
    });

    it('opens the public robot profile', async () => {
      renderPublic();
      await userEvent.click(screen.getByRole('link', { name: 'IronClaw, open the robot profile' }));
      expect(mockNavigate).toHaveBeenCalledWith('/robots/42');
    });
  });
});
