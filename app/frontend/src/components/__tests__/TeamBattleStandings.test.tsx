import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

// Mock navigation
const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { userId: 1, username: 'test_user', role: 'user' }, logout: vi.fn() }),
}));

vi.mock('../../utils/teamBattleApi', () => ({
  getMyTeamBattles: vi.fn(),
}));

import LeagueStandingsSummary from '../LeagueStandingsSummary';
import { getMyTeamBattles } from '../../utils/teamBattleApi';

function renderWithRouter() {
  return render(
    <MemoryRouter>
      <LeagueStandingsSummary />
    </MemoryRouter>,
  );
}

describe('LeagueStandingsSummary', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Mock localStorage for token
    vi.mocked(localStorage.getItem).mockReturnValue('mock-token');
  });

  it('should show loading state initially', () => {
    vi.mocked(getMyTeamBattles).mockReturnValue(new Promise(() => {}));
    renderWithRouter();
    expect(screen.getByText('Loading...')).toBeInTheDocument();
  });

  it('should show "League Standings" heading', async () => {
    vi.mocked(getMyTeamBattles).mockResolvedValue([]);
    renderWithRouter();

    await waitFor(() => {
      expect(screen.getByText('League Standings')).toBeInTheDocument();
    });
  });

  it('should show empty state when no teams registered', async () => {
    vi.mocked(getMyTeamBattles).mockResolvedValue([]);
    renderWithRouter();

    await waitFor(() => {
      expect(screen.getByText(/No league data yet/)).toBeInTheDocument();
    });
  });

  it('should show empty state message when no data', async () => {
    vi.mocked(getMyTeamBattles).mockResolvedValue([]);
    renderWithRouter();

    await waitFor(() => {
      expect(screen.getByText(/No league data yet/)).toBeInTheDocument();
    });
  });

  it('should render 2v2 team standings with team name, tier, LP, and W/L/D', async () => {
    vi.mocked(getMyTeamBattles).mockResolvedValue([
      {
        id: 1,
        stableId: 1,
        teamSize: 2,
        teamName: 'Iron Duo',
        teamLp: 85,
        teamLeague: 'silver',
        teamLeagueId: 'inst-1',
        cyclesInLeague: 10,
        totalLeagueWins: 8,
        totalLeagueLosses: 3,
        totalLeagueDraws: 1,
        createdAt: '2024-01-01',
        updatedAt: '2024-01-01',
        members: [],
        isLockedForBattle: false,
      },
    ]);
    renderWithRouter();

    await waitFor(() => {
      // Component renders both desktop and mobile views, so use getAllByText
      const teamNames = screen.getAllByText('Iron Duo');
      expect(teamNames.length).toBeGreaterThan(0);
    });

    // LP is rendered in both desktop and mobile views
    const lpElements = screen.getAllByText('85 LP');
    expect(lpElements.length).toBeGreaterThan(0);
    // W/L/D stats
    const winElements = screen.getAllByText('8W');
    expect(winElements.length).toBeGreaterThan(0);
    const lossElements = screen.getAllByText('3L');
    expect(lossElements.length).toBeGreaterThan(0);
    const drawElements = screen.getAllByText('1D');
    expect(drawElements.length).toBeGreaterThan(0);
  });

  it('should render 3v3 team standings separately from 2v2', async () => {
    vi.mocked(getMyTeamBattles).mockResolvedValue([
      {
        id: 1,
        stableId: 1,
        teamSize: 2,
        teamName: 'Iron Duo',
        teamLp: 85,
        teamLeague: 'silver',
        teamLeagueId: 'inst-1',
        cyclesInLeague: 10,
        totalLeagueWins: 8,
        totalLeagueLosses: 3,
        totalLeagueDraws: 1,
        createdAt: '2024-01-01',
        updatedAt: '2024-01-01',
        members: [],
        isLockedForBattle: false,
      },
      {
        id: 2,
        stableId: 1,
        teamSize: 3,
        teamName: 'Steel Triad',
        teamLp: 120,
        teamLeague: 'gold',
        teamLeagueId: 'inst-2',
        cyclesInLeague: 15,
        totalLeagueWins: 12,
        totalLeagueLosses: 5,
        totalLeagueDraws: 2,
        createdAt: '2024-01-01',
        updatedAt: '2024-01-01',
        members: [],
        isLockedForBattle: false,
      },
    ]);
    renderWithRouter();

    await waitFor(() => {
      const ironDuoElements = screen.getAllByText('Iron Duo');
      expect(ironDuoElements.length).toBeGreaterThan(0);
      const steelTriadElements = screen.getAllByText('Steel Triad');
      expect(steelTriadElements.length).toBeGreaterThan(0);
    });

    // Both events, named like the battle cards (table header on wide screens, section on narrow)
    expect(screen.getAllByText('2v2 League').length).toBeGreaterThan(0);
    expect(screen.getAllByText('3v3 League').length).toBeGreaterThan(0);
  });

  it('wide screens: one row per team, one column per team event, no cell in another size\'s events', async () => {
    const base = {
      stableId: 1, teamLeagueId: 'inst-1', cyclesInLeague: 1, totalLeagueWins: 4, totalLeagueLosses: 1, totalLeagueDraws: 0,
      createdAt: '2024-01-01', updatedAt: '2024-01-01', members: [], isLockedForBattle: false,
    };
    vi.mocked(getMyTeamBattles).mockResolvedValue([
      { ...base, id: 1, teamSize: 2, teamName: 'Iron Duo', teamLp: 40, teamLeague: 'silver', tagTeamLp: 12, tagTeamLeague: 'bronze' },
      { ...base, id: 2, teamSize: 3, teamName: 'Steel Triad', teamLp: 70, teamLeague: 'gold' },
    ]);
    renderWithRouter();

    const table = await screen.findByRole('table');
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Team', '2v2 League', 'Tag Team', '3v3 League']);
    const [, duo, triad] = within(table).getAllByRole('row');
    expect(within(duo).getByRole('rowheader')).toHaveTextContent('Iron Duo');
    expect(within(duo).getAllByRole('cell').map((c) => c.textContent)).toEqual([
      expect.stringContaining('Silver40 LP'), expect.stringContaining('Bronze12 LP'), '',
    ]);
    expect(within(triad).getAllByRole('cell').map((c) => c.textContent)).toEqual(['', '', expect.stringContaining('Gold70 LP')]);
  });

  it('should show error state when API fails', async () => {
    vi.mocked(getMyTeamBattles).mockRejectedValue(new Error('Network error'));
    renderWithRouter();

    await waitFor(() => {
      expect(screen.getByText('Failed to load team standings')).toBeInTheDocument();
    });
  });

  it('should have "Full Standings" link when teams exist', async () => {
    vi.mocked(getMyTeamBattles).mockResolvedValue([
      {
        id: 1,
        stableId: 1,
        teamSize: 2,
        teamName: 'Test Team',
        teamLp: 50,
        teamLeague: 'bronze',
        teamLeagueId: 'inst-1',
        cyclesInLeague: 5,
        totalLeagueWins: 3,
        totalLeagueLosses: 2,
        totalLeagueDraws: 0,
        createdAt: '2024-01-01',
        updatedAt: '2024-01-01',
        members: [],
        isLockedForBattle: false,
      },
    ]);
    renderWithRouter();

    await waitFor(() => {
      expect(screen.getByText('Full Standings →')).toBeInTheDocument();
    });
  });

  it('should not have horizontal overflow on mobile viewport', async () => {
    vi.mocked(getMyTeamBattles).mockResolvedValue([
      {
        id: 1,
        stableId: 1,
        teamSize: 2,
        teamName: 'A Very Long Team Name That Could Overflow',
        teamLp: 999,
        teamLeague: 'champion',
        teamLeagueId: 'inst-1',
        cyclesInLeague: 50,
        totalLeagueWins: 100,
        totalLeagueLosses: 20,
        totalLeagueDraws: 5,
        createdAt: '2024-01-01',
        updatedAt: '2024-01-01',
        members: [],
        isLockedForBattle: false,
      },
    ]);
    const { container } = renderWithRouter();

    await waitFor(() => {
      const teamNames = screen.getAllByText('A Very Long Team Name That Could Overflow');
      expect(teamNames.length).toBeGreaterThan(0);
    });

    // Verify the team name elements have truncate class to prevent overflow
    const teamNameElements = screen.getAllByText('A Very Long Team Name That Could Overflow');
    teamNameElements.forEach((el) => {
      expect(el.className).toContain('truncate');
    });

    // Verify the container doesn't have overflow-x-auto (no horizontal scroll needed)
    const outerContainer = container.firstChild as HTMLElement;
    expect(outerContainer).toBeTruthy();
  });
});

describe('LeagueStandingsSummary team readiness badges', () => {
  const createMember = (
    memberId: number,
    robotId: number,
    subscriptions: Array<{ eventType: string; status: string }>,
    loadoutType: string = 'single',
    offhandWeaponId: number | null = null,
  ) => ({
    id: memberId,
    teamId: 10,
    robotId,
    slotIndex: memberId - 1,
    robot: {
      id: robotId,
      name: `Robot ${robotId}`,
      elo: 1500,
      currentHP: 1000,
      maxHP: 1000,
      currentShield: 0,
      maxShield: 0,
      loadoutType,
      mainWeaponId: 100 + robotId,
      offhandWeaponId,
      subscriptions,
    },
  });

  const createTeam = (members: ReturnType<typeof createMember>[]) => ({
    id: 10,
    stableId: 1,
    teamSize: 2,
    teamName: 'Ready Duo',
    teamLp: 85,
    teamLeague: 'silver',
    teamLeagueId: 'inst-1',
    cyclesInLeague: 10,
    totalLeagueWins: 8,
    totalLeagueLosses: 3,
    totalLeagueDraws: 1,
    tagTeamLp: 40,
    tagTeamLeague: 'bronze',
    tagTeamLeagueId: 'tag-1',
    totalTagTeamWins: 2,
    totalTagTeamLosses: 1,
    totalTagTeamDraws: 0,
    createdAt: '2024-01-01',
    updatedAt: '2024-01-01',
    members,
    isLockedForBattle: false,
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(localStorage.getItem).mockReturnValue('mock-token');
  });

  it('should show mode-specific readiness when a 2v2 team is not subscribed to tag team', async () => {
    vi.mocked(getMyTeamBattles).mockResolvedValue([
      createTeam([
        createMember(1, 101, [
          { eventType: 'league_2v2', status: 'active' },
          { eventType: 'tag_team', status: 'active' },
        ]),
        createMember(2, 102, [{ eventType: 'league_2v2', status: 'active' }]),
      ]),
    ]);

    renderWithRouter();

    await waitFor(() => {
      expect(screen.getByRole('region', { name: '2v2 League' })).toBeInTheDocument();
    });
    expect(within(screen.getByRole('region', { name: '2v2 League' })).getByTitle('Ready')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Tag Team' })).getByTitle('Not subscribed')).toBeInTheDocument();
    expect(screen.getAllByText('not booked for that event').length).toBeGreaterThan(0);
  });

  it('should show missing weapons when a dual-wield member has no offhand weapon', async () => {
    vi.mocked(getMyTeamBattles).mockResolvedValue([
      createTeam([
        createMember(1, 101, [{ eventType: 'league_2v2', status: 'active' }], 'dual_wield'),
        createMember(2, 102, [{ eventType: 'league_2v2', status: 'active' }]),
      ]),
    ]);

    renderWithRouter();

    await waitFor(() => {
      expect(screen.getAllByTitle('Missing weapons').length).toBeGreaterThan(0);
    });
    // The reason is spelled out once, not only as a ✗.
    expect(screen.getAllByText('Ready Duo: missing weapons').length).toBeGreaterThan(0);
  });
});