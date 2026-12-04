import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { getMyTeamBattles, TeamBattle } from '../utils/teamBattleApi';
import { getLeagueTierColor, getLeagueTierName } from '../utils/matchmakingApi';
import { useRobotStore } from '../stores';
import { useStableOverview } from '../hooks/useSubscriptions';
import { api } from '../utils/api';
import { useApiQuery } from '../hooks/useApiQuery';
import { BATTLE_MODE_CONFIG, type BattleModeType } from '../utils/battleModeConfig';
import type { PlacementStandingResponse } from '@shared/types';

interface KothStanding {
  robotId: number;
  robotName: string;
  tier: string;
  leaguePoints: number;
  wins: number;
  totalMatches: number;
  bestPlacement: number | null;
}

// KotH and Grand Melee share the same shape
type GrandMeleeStanding = KothStanding;

type TeamEventType = 'league_2v2' | 'tag_team' | 'league_3v3';

interface TeamReadiness {
  isReady: boolean;
  label: string;
}

/** Mirrors team scheduling prerequisites that are available in the team payload. */
function getTeamReadiness(team: TeamBattle, eventType: TeamEventType): TeamReadiness {
  if (team.members.length !== team.teamSize) {
    return { isReady: false, label: 'Incomplete team' };
  }

  const allMembersHaveWeapons = team.members.every(({ robot }) => {
    const requiresOffhand = robot.loadoutType === 'dual_wield' || robot.loadoutType === 'weapon_shield';
    const hasValidLoadout = robot.loadoutType === 'single'
      || robot.loadoutType === 'two_handed'
      || requiresOffhand;
    return hasValidLoadout
      && robot.mainWeaponId !== null
      && (!requiresOffhand || robot.offhandWeaponId !== null);
  });
  if (!allMembersHaveWeapons) {
    return { isReady: false, label: 'Missing weapons' };
  }

  const allMembersSubscribed = team.members.every(({ robot }) =>
    robot.subscriptions?.some(subscription =>
      subscription.eventType === eventType && subscription.status === 'active',
    ) ?? false,
  );
  return allMembersSubscribed
    ? { isReady: true, label: 'Ready' }
    : { isReady: false, label: 'Not subscribed' };
}

interface RobotRef {
  id: number;
  name: string;
}

interface SummaryData {
  teams: TeamBattle[];
  kothStandings: KothStanding[];
  grandMeleeStandings: GrandMeleeStanding[];
}

/** One robot's KotH or Grand Melee standing; a robot without one (or a failed read) is left out. */
async function loadPlacementStanding(
  robot: RobotRef,
  mode: 'koth' | 'grand-melee',
  signal: AbortSignal,
): Promise<KothStanding | null> {
  try {
    const result = await api.get<PlacementStandingResponse>(`/api/robots/${robot.id}/${mode}-standing`, { signal });
    if (!result.standing) return null;
    return {
      robotId: robot.id,
      robotName: robot.name,
      tier: result.standing.tier,
      leaguePoints: result.standing.leaguePoints,
      wins: result.standing.wins,
      totalMatches: result.standing.totalMatches ?? 0,
      bestPlacement: result.standing.bestPlacement,
    };
  } catch {
    return null;
  }
}

async function loadSummary(robots: RobotRef[], signal: AbortSignal): Promise<SummaryData> {
  const [teams, koth, grandMelee] = await Promise.all([
    getMyTeamBattles(undefined, signal),
    Promise.all(robots.map((robot) => loadPlacementStanding(robot, 'koth', signal))),
    Promise.all(robots.map((robot) => loadPlacementStanding(robot, 'grand-melee', signal))),
  ]);
  return {
    teams,
    kothStandings: koth.filter((r): r is KothStanding => r !== null),
    grandMeleeStandings: grandMelee.filter((r): r is GrandMeleeStanding => r !== null),
  };
}

function LeagueStandingsSummary() {
  const navigate = useNavigate();
  const robots = useRobotStore(state => state.robots);
  const { data: stableOverview } = useStableOverview();

  // Refetch only when the set of robots (or a name) changes, not on every
  // robot-store refresh (repairs, HP updates).
  const robotKey = JSON.stringify(robots.map((robot) => [robot.id, robot.name]));
  const robotRefs = useMemo<RobotRef[]>(
    () => (JSON.parse(robotKey) as Array<[number, string]>).map(([id, name]) => ({ id, name })),
    [robotKey],
  );
  // A 401 ends the session in the API client; this panel only reports other failures.
  const summary = useApiQuery((signal) => loadSummary(robotRefs, signal), [robotRefs]);
  const teams = summary.data?.teams ?? [];
  const kothStandings = summary.data?.kothStandings ?? [];
  const grandMeleeStandings = summary.data?.grandMeleeStandings ?? [];
  const loading = summary.loading && summary.data === null;
  const error = summary.error ? 'Failed to load team standings' : null;

  // Build per-robot subscription lookup
  const robotSubscriptionMap = new Map<number, string[]>();
  if (stableOverview) {
    for (const robot of stableOverview.robots) {
      robotSubscriptionMap.set(robot.robotId, robot.subscriptions.map(s => s.eventType));
    }
  }

  if (loading) {
    return (
      <div className="bg-surface p-4 rounded-lg border border-white/10">
        <h3 className="text-base font-semibold mb-3">League Standings</h3>
        <p className="text-sm text-secondary">Loading...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-surface p-4 rounded-lg border border-white/10">
        <h3 className="text-base font-semibold mb-3">League Standings</h3>
        <p className="text-sm text-error">{error}</p>
      </div>
    );
  }

  if (teams.length === 0 && robots.length === 0) {
    return (
      <div className="bg-surface p-4 rounded-lg border border-white/10">
        <h3 className="text-base font-semibold mb-3">League Standings</h3>
        <p className="text-sm text-secondary">No league data yet.</p>
      </div>
    );
  }

  const teams2v2 = teams.filter(t => t.teamSize === 2);
  const teams3v3 = teams.filter(t => t.teamSize === 3);
  const robotReadiness = (robotId: number, mode: BattleModeType): TeamReadiness =>
    (robotSubscriptionMap.get(robotId)?.includes(mode) ?? false)
      ? { isReady: true, label: 'Ready' }
      : { isReady: false, label: 'Not subscribed' };
  const placementEntries = (standings: KothStanding[], mode: 'koth' | 'grand_melee'): StandingEntry[] =>
    robots.map((robot) => {
      const standing = standings.find(s => s.robotId === robot.id) ?? null;
      return {
        key: `${mode}-${robot.id}`,
        rowKey: `robot-${robot.id}`,
        name: robot.name,
        tier: standing?.tier ?? null,
        lp: standing?.leaguePoints ?? null,
        record: standing
          ? { kind: 'placement', wins: standing.wins, matches: standing.totalMatches, best: standing.bestPlacement }
          : null,
        readiness: robotReadiness(robot.id, mode),
      };
    });

  const blocks: StandingBlock[] = [
    {
      mode: 'league_1v1',
      entries: robots.map((robot) => ({
        key: `1v1-${robot.id}`,
        rowKey: `robot-${robot.id}`,
        name: robot.name,
        tier: robot.currentLeague ?? null,
        lp: robot.leaguePoints ?? null,
        record: {
          kind: 'league',
          wins: robot.totalLeague1v1Wins ?? 0,
          losses: robot.totalLeague1v1Losses ?? 0,
          draws: robot.totalLeague1v1Draws ?? 0,
        },
        readiness: robotReadiness(robot.id, 'league_1v1'),
      })),
    },
    { mode: 'koth', entries: placementEntries(kothStandings, 'koth') },
    { mode: 'grand_melee', entries: placementEntries(grandMeleeStandings, 'grand_melee') },
    {
      mode: 'league_2v2',
      entries: teams2v2.map((team) => ({
        key: `2v2-${team.id}`,
        rowKey: `team-${team.id}`,
        name: team.teamName,
        tier: team.teamLeague,
        lp: typeof team.teamLp === 'number' ? team.teamLp : null,
        record: { kind: 'league', wins: team.totalLeagueWins, losses: team.totalLeagueLosses, draws: team.totalLeagueDraws },
        readiness: getTeamReadiness(team, 'league_2v2'),
      })),
    },
    {
      mode: 'tag_team',
      entries: teams2v2.map((team) => ({
        key: `tt-${team.id}`,
        rowKey: `team-${team.id}`,
        name: team.teamName,
        tier: team.tagTeamLeague,
        lp: typeof team.tagTeamLp === 'number' ? team.tagTeamLp : null,
        record: {
          kind: 'league',
          wins: team.totalTagTeamWins || 0,
          losses: team.totalTagTeamLosses || 0,
          draws: team.totalTagTeamDraws || 0,
        },
        readiness: getTeamReadiness(team, 'tag_team'),
      })),
    },
    {
      mode: 'league_3v3',
      entries: teams3v3.map((team) => ({
        key: `3v3-${team.id}`,
        rowKey: `team-${team.id}`,
        name: team.teamName,
        tier: team.teamLeague,
        lp: typeof team.teamLp === 'number' ? team.teamLp : null,
        record: { kind: 'league', wins: team.totalLeagueWins, losses: team.totalLeagueLosses, draws: team.totalLeagueDraws },
        readiness: getTeamReadiness(team, 'league_3v3'),
      })),
    },
  ].filter((block): block is StandingBlock => block.entries.length > 0);

  return (
    <div className="bg-surface p-4 rounded-lg border border-white/10">
      <div className="flex justify-between items-center mb-3">
        <h3 className="text-base font-semibold">League Standings</h3>
        <button
          onClick={() => navigate('/league-standings')}
          className="text-primary hover:text-primary-light text-xs font-semibold"
        >
          Full Standings →
        </button>
      </div>

      {/* Wide screens: one row per robot or team, one column per event. */}
      <div className="hidden lg:block space-y-3">
        <StandingMatrix blocks={blocks} modes={ROBOT_MODES} nameHeading="Robot" />
        <StandingMatrix blocks={blocks} modes={TEAM_MODES} nameHeading="Team" />
        <ReadinessNotes blocks={blocks} />
      </div>

      {/* Phones and tablets: a card per robot or team, grouped by event. */}
      <div className="lg:hidden space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {blocks.map((block) => <StandingBlockView key={block.mode} block={block} />)}
        </div>
        <ReadinessNotes blocks={blocks} />
      </div>
    </div>
  );
}

type StandingRecord =
  | { kind: 'league'; wins: number; losses: number; draws: number }
  | { kind: 'placement'; wins: number; matches: number; best: number | null };

/** One robot or team in one mode. Tier/LP are null without a standing (Unranked). */
interface StandingEntry {
  key: string;
  /** The robot or team: one row on wide screens. */
  rowKey: string;
  name: string;
  tier: string | null | undefined;
  lp: number | null;
  /** Null for a placement mode the robot has not played. */
  record: StandingRecord | null;
  readiness: TeamReadiness;
}

interface StandingBlock {
  mode: BattleModeType;
  entries: StandingEntry[];
}

const ROBOT_MODES: readonly BattleModeType[] = ['league_1v1', 'koth', 'grand_melee'];
const TEAM_MODES: readonly BattleModeType[] = ['league_2v2', 'tag_team', 'league_3v3'];

/** Robots (or teams) as rows and the given events as columns; a team has no cell in another team size's events. */
function StandingMatrix({ blocks, modes, nameHeading }: { blocks: StandingBlock[]; modes: readonly BattleModeType[]; nameHeading: string }) {
  const shown = blocks.filter((block) => modes.includes(block.mode));
  if (shown.length === 0) return null;
  const rows = new Map<string, { name: string; cells: Map<BattleModeType, StandingEntry> }>();
  for (const block of shown) {
    for (const entry of block.entries) {
      const row = rows.get(entry.rowKey) ?? { name: entry.name, cells: new Map<BattleModeType, StandingEntry>() };
      row.cells.set(block.mode, entry);
      rows.set(entry.rowKey, row);
    }
  }
  return (
    <table className="w-full table-fixed text-xs">
      <thead>
        <tr>
          <th scope="col" className="w-44 xl:w-56 pb-1.5 text-left font-medium text-secondary">{nameHeading}</th>
          {shown.map((block) => {
            const config = BATTLE_MODE_CONFIG[block.mode];
            return (
              <th key={block.mode} scope="col" className="pb-1.5 pl-3 text-left font-normal">
                <span className={`px-1.5 py-0.5 rounded font-semibold ${config.badgeColor}`}>{config.eventLabel}</span>
              </th>
            );
          })}
        </tr>
      </thead>
      <tbody className="divide-y divide-white/5">
        {[...rows].map(([rowKey, row]) => (
          <tr key={rowKey} className="bg-surface-elevated">
            <th scope="row" className="py-1.5 pl-2.5 pr-2 text-left text-sm font-medium text-foreground truncate" title={row.name}>{row.name}</th>
            {shown.map((block) => {
              const entry = row.cells.get(block.mode);
              return (
                <td key={block.mode} className="py-1.5 pl-3 pr-2.5">
                  {entry && (
                    <div className="flex items-center gap-2 whitespace-nowrap overflow-hidden">
                      <TierLp entry={entry} />
                      <span className="ml-auto"><RecordText record={entry.record} /></span>
                      <ReadinessMark readiness={entry.readiness} />
                    </div>
                  )}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** What the ✗ marks mean, and the teams that cannot play for another reason than booking. */
function ReadinessNotes({ blocks }: { blocks: StandingBlock[] }) {
  const problems = new Map<string, string>();
  let unbooked = false;
  for (const entry of blocks.flatMap((block) => block.entries)) {
    if (entry.readiness.isReady) continue;
    if (entry.readiness.label === 'Not subscribed') unbooked = true;
    else problems.set(entry.name, entry.readiness.label.toLowerCase());
  }
  const notes = [
    ...(unbooked ? ['not booked for that event'] : []),
    ...[...problems].map(([name, problem]) => `${name}: ${problem}`),
  ];
  if (notes.length === 0) return null;
  return (
    <p className="text-xs text-secondary">
      {notes.map((note, index) => (
        <span key={note}>{index > 0 && ' · '}<span className="text-error">✗</span> {note}</span>
      ))}
    </p>
  );
}

/** Robots or teams of one event (narrow screens), with the event badge of the battle cards. */
function StandingBlockView({ block }: { block: StandingBlock }) {
  const config = BATTLE_MODE_CONFIG[block.mode];
  return (
    <section aria-label={config.eventLabel} className="min-w-0">
      <div className="mb-1.5">
        <span className={`text-xs px-1.5 py-0.5 rounded font-semibold ${config.badgeColor}`}>{config.eventLabel}</span>
      </div>
      <ul className="space-y-1.5">
        {block.entries.map((entry) => <StandingCard key={entry.key} entry={entry} />)}
      </ul>
    </section>
  );
}

function TierLp({ entry }: { entry: StandingEntry }) {
  return (
    <span className="flex items-center gap-2">
      <span className={entry.tier ? getLeagueTierColor(entry.tier) : 'text-secondary'}>{getLeagueTierName(entry.tier)}</span>
      <span className="text-secondary">{entry.lp != null ? `${entry.lp} LP` : '— LP'}</span>
    </span>
  );
}

function RecordText({ record }: { record: StandingRecord | null }) {
  if (!record) return <span className="text-secondary">No matches</span>;
  if (record.kind === 'placement') {
    return (
      <span className="text-secondary" title={`${record.wins} wins in ${record.matches} matches`}>
        <span className="text-success">{record.wins}W</span> / {record.matches}
        {record.best != null && <span> · best #{record.best}</span>}
      </span>
    );
  }
  return (
    <span className="text-secondary" title="Wins / losses / draws">
      <span className="text-success">{record.wins}W</span>
      <span className="mx-0.5">/</span>
      <span className="text-error">{record.losses}L</span>
      <span className="mx-0.5">/</span>
      <span className="text-warning">{record.draws}D</span>
    </span>
  );
}

/** ✓ / ✗ chip; `withLabel` spells out the reason, otherwise it is a tooltip and screen-reader text. */
function ReadinessMark({ readiness, withLabel = false }: { readiness: TeamReadiness; withLabel?: boolean }) {
  return (
    <span
      className={`flex-shrink-0 text-xs px-1.5 py-0.5 rounded ${readiness.isReady ? 'bg-success/20 text-success' : 'bg-error/20 text-error'}`}
      title={readiness.label}
    >
      <span aria-hidden={!withLabel}>{readiness.isReady ? '✓' : '✗'}</span>
      {withLabel ? ` ${readiness.label}` : <span className="sr-only">{readiness.label}</span>}
    </span>
  );
}

function StandingCard({ entry }: { entry: StandingEntry }) {
  return (
    <li className="bg-surface-elevated border border-white/10 rounded-lg p-2.5">
      <div className="flex items-center justify-between gap-2 mb-1">
        <div className="min-w-0 font-medium text-sm text-foreground truncate">{entry.name}</div>
        {/* Spelled out only for team problems; a plain ✗ (not booked) keeps long robot names readable. */}
        <ReadinessMark readiness={entry.readiness} withLabel={!entry.readiness.isReady && entry.readiness.label !== 'Not subscribed'} />
      </div>
      <div className="flex items-center justify-between gap-2 text-xs">
        <TierLp entry={entry} />
        <div className="whitespace-nowrap"><RecordText record={entry.record} /></div>
      </div>
    </li>
  );
}

export default LeagueStandingsSummary;
