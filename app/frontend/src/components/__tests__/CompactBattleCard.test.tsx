import { describe, it, expect, vi } from 'vitest';
import { screen, fireEvent } from '@testing-library/react';
import { renderWithRouter } from '../../test-utils';
import CompactBattleCard from '../CompactBattleCard';
import { BattleHistory } from '../../utils/matchmakingApi';

// Mock useNavigate
const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

// Mock useAuth
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 1, username: 'testuser' },
    logout: vi.fn(),
  }),
}));

vi.mock('../../utils/teamBattleApi', async (importOriginal) => {
  const actual = await importOriginal() as Record<string, unknown>;
  return {
    ...actual,
  };
});

function makeLeagueBattle(overrides: Partial<BattleHistory> = {}): BattleHistory {
  return {
    id: 200,
    battleType: 'league_1v1',
    createdAt: '2026-04-10T12:00:00Z',
    winnerId: 10,
    robot1Id: 10,
    robot2Id: 20,
    robot1: { id: 10, name: 'IronClaw', userId: 1, user: { username: 'testuser' } },
    robot2: { id: 20, name: 'SteelFang', userId: 2, user: { username: 'opponent' } },
    robot1ELOBefore: 1200,
    robot1ELOAfter: 1225,
    robot2ELOBefore: 1150,
    robot2ELOAfter: 1125,
    robot1FinalHP: 80,
    robot2FinalHP: 0,
    winnerReward: 500,
    loserReward: 100,
    durationSeconds: 90,
    leagueType: 'bronze',
    ...overrides,
  } as BattleHistory;
}

const defaultProps = {
  myRobotId: 10,
  eloChange: 25,
  reward: 500,
  outcome: 'win' as const,
  onClick: vi.fn(),
};

describe('CompactBattleCard economic indicators', () => {
  /**
   * Validates: Requirements 7.1
   */
  it('should display prestige indicator when prestige > 0', () => {
    const battle = makeLeagueBattle();

    renderWithRouter(
      <CompactBattleCard
        battle={battle}
        myRobot={battle.robot1}
        opponent={battle.robot2}
        prestige={5}
        {...defaultProps}
      />
    );

    expect(screen.getAllByText('⭐+5').length).toBeGreaterThan(0);
  });

  /**
   * Validates: Requirements 7.2
   */
  it('should display fame indicator when fame > 0', () => {
    const battle = makeLeagueBattle();

    renderWithRouter(
      <CompactBattleCard
        battle={battle}
        myRobot={battle.robot1}
        opponent={battle.robot2}
        fame={3}
        {...defaultProps}
      />
    );

    expect(screen.getAllByText('🎖️+3').length).toBeGreaterThan(0);
  });

  /**
   * Validates: Requirements 7.3
   */
  it('should display total credits (base reward + streaming revenue)', () => {
    const battle = makeLeagueBattle();

    renderWithRouter(
      <CompactBattleCard
        battle={battle}
        myRobot={battle.robot1}
        opponent={battle.robot2}
        streamingRevenue={150}
        reward={500}
        eloChange={25}
        outcome="win"
        myRobotId={10}
        onClick={vi.fn()}
      />
    );

    // Total credits = 500 + 150 = 650
    expect(screen.getAllByText('₡650').length).toBeGreaterThan(0);
  });

  /**
   * Validates: Requirements 7.4
   */
  it('should omit prestige indicator when prestige is 0', () => {
    const battle = makeLeagueBattle();

    renderWithRouter(
      <CompactBattleCard
        battle={battle}
        myRobot={battle.robot1}
        opponent={battle.robot2}
        prestige={0}
        {...defaultProps}
      />
    );

    expect(screen.queryByText(/⭐\+/)).toBeNull();
  });

  /**
   * Validates: Requirements 7.4
   */
  it('should omit prestige indicator when prestige is undefined', () => {
    const battle = makeLeagueBattle();

    renderWithRouter(
      <CompactBattleCard
        battle={battle}
        myRobot={battle.robot1}
        opponent={battle.robot2}
        {...defaultProps}
      />
    );

    expect(screen.queryByText(/⭐\+/)).toBeNull();
  });

  /**
   * Validates: Requirements 7.4
   */
  it('should omit fame indicator when fame is 0', () => {
    const battle = makeLeagueBattle();

    renderWithRouter(
      <CompactBattleCard
        battle={battle}
        myRobot={battle.robot1}
        opponent={battle.robot2}
        fame={0}
        {...defaultProps}
      />
    );

    expect(screen.queryByText(/🎖️\+/)).toBeNull();
  });

  /**
   * Validates: Requirements 7.4
   */
  it('should omit fame indicator when fame is undefined', () => {
    const battle = makeLeagueBattle();

    renderWithRouter(
      <CompactBattleCard
        battle={battle}
        myRobot={battle.robot1}
        opponent={battle.robot2}
        {...defaultProps}
      />
    );

    expect(screen.queryByText(/🎖️\+/)).toBeNull();
  });

  /**
   * Validates: Requirements 7.6
   */
  it('should render prestige in info colour (text-info)', () => {
    const battle = makeLeagueBattle();

    renderWithRouter(
      <CompactBattleCard
        battle={battle}
        myRobot={battle.robot1}
        opponent={battle.robot2}
        prestige={10}
        {...defaultProps}
      />
    );

    const prestigeElements = screen.getAllByText('⭐+10');
    // At least one element should have the info color class
    const hasInfoColor = prestigeElements.some(
      (el) => el.className.includes('text-info') || el.closest('[class*="text-info"]') !== null
    );
    expect(hasInfoColor).toBe(true);
  });

  /**
   * Validates: Requirements 7.6
   */
  it('should render fame in warning colour (text-warning)', () => {
    const battle = makeLeagueBattle();

    renderWithRouter(
      <CompactBattleCard
        battle={battle}
        myRobot={battle.robot1}
        opponent={battle.robot2}
        fame={7}
        {...defaultProps}
      />
    );

    const fameElements = screen.getAllByText('🎖️+7');
    // At least one element should have the warning color class
    const hasWarningColor = fameElements.some(
      (el) => el.className.includes('text-warning') || el.closest('[class*="text-warning"]') !== null
    );
    expect(hasWarningColor).toBe(true);
  });

  /**
   * Validates: Requirements 7.3
   */
  it('should display only base reward when streamingRevenue is undefined', () => {
    const battle = makeLeagueBattle();

    renderWithRouter(
      <CompactBattleCard
        battle={battle}
        myRobot={battle.robot1}
        opponent={battle.robot2}
        reward={500}
        eloChange={25}
        outcome="win"
        myRobotId={10}
        onClick={vi.fn()}
      />
    );

    // Total credits = 500 + 0 = 500
    expect(screen.getAllByText('₡500').length).toBeGreaterThan(0);
  });
});

describe('CompactBattleCard bye state', () => {
  it('should prioritize BYE, omit the opponent, and remain keyboard operable', () => {
    const battle = makeLeagueBattle({
      isByeMatch: true,
      winnerId: null,
      robot2Id: null,
      robot2: null,
    });
    const onClick = vi.fn();

    renderWithRouter(
      <CompactBattleCard
        battle={battle}
        myRobot={battle.robot1}
        opponent={null}
        reward={25}
        streamingRevenue={0}
        outcome="win"
        eloChange={0}
        myRobotId={10}
        onClick={onClick}
      />,
    );

    expect(screen.getAllByText('BYE').length).toBeGreaterThan(0);
    expect(screen.getAllByText('No opponent — walkover').length).toBeGreaterThan(0);
    expect(screen.queryByText('DRAW')).toBeNull();

    const card = screen.getAllByRole('button', { name: /IronClaw bye result/i })[0];
    expect(card).toHaveAttribute('tabindex', '0');
    fireEvent.keyDown(card, { key: 'Enter' });
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe('CompactBattleCard responsive and accessible layout', () => {
  it.each([320, 768, 1023, 1024])('should retain reward and bye content without horizontal overflow at %spx', (width) => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
    const { unmount } = renderWithRouter(
      <CompactBattleCard
        battle={makeLeagueBattle({
          isByeMatch: true,
          winnerId: null,
          robot2Id: null,
          robot2: null,
        })}
        myRobot={makeLeagueBattle().robot1}
        opponent={null}
        reward={25}
        streamingRevenue={0}
        outcome="win"
        eloChange={0}
        myRobotId={10}
        onClick={vi.fn()}
      />,
    );

    const card = screen.getByRole('button', { name: /IronClaw bye result/i });
    expect(card.textContent).toContain('BYE');
    expect(card.textContent).toContain('25');
    expect(card.textContent).toContain('No opponent — walkover');
    expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth);
    expect(card.className).toContain('min-h-[44px]');
    expect(Array.from(card.children).some(child => child.className.includes('hidden lg:flex'))).toBe(true);
    expect(Array.from(card.children).some(child => child.className.includes('lg:hidden'))).toBe(true);

    unmount();
  });
});

// T22 — forfeits in battle history (design §9.3). The label keys on
// `forfeitedRobotIds`, so it covers two-sided forfeits and a forfeiter's last
// place in a fought KotH / Grand Melee battle alike.
describe('CompactBattleCard forfeit labels', () => {
  it('should tell the forfeiter it forfeited for having no main weapon', () => {
    const battle = makeLeagueBattle({ winnerId: 20, isForfeit: true, forfeitedRobotIds: [10] });
    renderWithRouter(
      <CompactBattleCard
        battle={battle}
        myRobot={battle.robot1}
        opponent={battle.robot2}
        {...defaultProps}
        outcome="loss"
        reward={0}
      />,
    );
    expect(screen.getAllByText('Forfeit — no main weapon').length).toBeGreaterThan(0);
    expect(screen.queryByText(/won by forfeit/)).toBeNull();
  });

  it('should tell the winner the opponent forfeited', () => {
    const battle = makeLeagueBattle({ isForfeit: true, forfeitedRobotIds: [20] });
    renderWithRouter(
      <CompactBattleCard
        battle={battle}
        myRobot={battle.robot1}
        opponent={battle.robot2}
        {...defaultProps}
      />,
    );
    expect(screen.getAllByText('SteelFang — won by forfeit').length).toBeGreaterThan(0);
    expect(screen.queryByText('Forfeit — no main weapon')).toBeNull();
  });

  it('should label a forfeiter placed last in a fought KotH battle', () => {
    const battle = makeLeagueBattle({
      battleType: 'koth',
      winnerId: 30,
      kothPlacement: 6,
      kothParticipantCount: 6,
      isForfeit: false,
      forfeitedRobotIds: [10],
    });
    renderWithRouter(
      <CompactBattleCard
        battle={battle}
        myRobot={battle.robot1}
        opponent={null}
        {...defaultProps}
        outcome="loss"
      />,
    );
    expect(screen.getAllByText('Forfeit — no main weapon').length).toBeGreaterThan(0);
  });

  it('should show no forfeit label on a fought battle', () => {
    const battle = makeLeagueBattle({ isForfeit: false, forfeitedRobotIds: [] });
    renderWithRouter(
      <CompactBattleCard
        battle={battle}
        myRobot={battle.robot1}
        opponent={battle.robot2}
        {...defaultProps}
      />,
    );
    expect(screen.queryByText(/forfeit/i)).toBeNull();
  });
});

describe('CompactBattleCard team names', () => {
  const teamBattle = (battleType: string): BattleHistory => makeLeagueBattle({
    battleType,
    team1TeamName: 'Alpha Squad',
    team2TeamName: 'Bravo Squad',
    participants: [
      { robotId: 10, team: 1 },
      { robotId: 20, team: 2 },
    ] as BattleHistory['participants'],
  });

  it.each(['league_2v2', 'tournament_3v3', 'tag_team'])('%s: lists the viewer\'s team first when it is team 2', (battleType) => {
    renderWithRouter(
      <CompactBattleCard
        {...defaultProps}
        battle={teamBattle(battleType)}
        myRobotId={20}
        myRobot={{ id: 20, name: 'SteelFang', userId: 2 }}
        opponent={{ id: 10, name: 'IronClaw', userId: 1 }}
      />,
    );
    const matchup = screen.getAllByText('Bravo Squad')[0].parentElement as HTMLElement;
    expect(matchup.textContent).toMatch(/^Bravo Squad\s*vs\s*Alpha Squad/);
  });

  it('lists team 1 first for a team 1 viewer', () => {
    renderWithRouter(
      <CompactBattleCard
        {...defaultProps}
        battle={teamBattle('league_2v2')}
        myRobot={{ id: 10, name: 'IronClaw', userId: 1 }}
        opponent={{ id: 20, name: 'SteelFang', userId: 2 }}
      />,
    );
    const matchup = screen.getAllByText('Alpha Squad')[0].parentElement as HTMLElement;
    expect(matchup.textContent).toMatch(/^Alpha Squad\s*vs\s*Bravo Squad/);
  });
});

// The badge names the event; the text next to it is the tier, or the
// tournament number and round.
describe('CompactBattleCard event badge and detail', () => {
  const renderCard = (overrides: Partial<BattleHistory>): void => {
    renderWithRouter(
      <CompactBattleCard
        {...defaultProps}
        battle={makeLeagueBattle(overrides)}
        myRobot={{ id: 10, name: 'IronClaw', userId: 1 }}
        opponent={{ id: 20, name: 'SteelFang', userId: 2 }}
      />,
    );
  };

  it.each([
    [{ battleType: 'league_1v1', leagueType: 'silver' }, '1v1 League', 'Silver'],
    [{ battleType: 'league_3v3', leagueType: 'gold' }, '3v3 League', 'Gold'],
    [{ battleType: 'tag_team', leagueType: 'diamond' }, 'Tag Team', 'Diamond'],
    [{ battleType: 'koth', leagueType: 'platinum' }, 'King of the Hill', 'Platinum'],
    [{ battleType: 'grand_melee', leagueType: 'bronze' }, 'Grand Melee', 'Bronze'],
    [
      { battleType: 'tournament_1v1', tournamentName: '1v1 Tournament #2', tournamentRound: 2, tournamentMaxRounds: 4 },
      '1v1 Tournament',
      '#2 • Quarter-finals',
    ],
    [
      { battleType: 'tournament_2v2', tournamentName: '2v2 Tournament #7', tournamentRound: 4, tournamentMaxRounds: 4 },
      '2v2 Tournament',
      '#7 • Finals',
    ],
  ] as Array<[Partial<BattleHistory>, string, string]>)('%o: shows "%s" with "%s"', (overrides, badge, detail) => {
    renderCard(overrides);
    expect(screen.getAllByText(badge).length).toBeGreaterThan(0);
    expect(screen.getAllByText(detail).length).toBeGreaterThan(0);
    expect(screen.queryByText('FFA')).toBeNull();
  });

  it('keeps a custom tournament name whole', () => {
    renderCard({ battleType: 'tournament_1v1', tournamentName: 'Winter Cup', tournamentRound: 3, tournamentMaxRounds: 3 });
    expect(screen.getAllByText('Winter Cup • Finals').length).toBeGreaterThan(0);
  });
});
