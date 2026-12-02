/**
 * One team on /team-battles, kept compact: the members (Active / Reserve for
 * 2v2), and one line per event the team can play with its tier, record and
 * LP, or which members still need booking. Rename, disband, replace a member
 * and (2v2) swap Active and Reserve.
 *
 * A scheduled battle locks the line-up (replace member, disband); a 2v2 team
 * may still swap Active and Reserve: same two robots, only the order changes.
 */
import { Link } from 'react-router-dom';
import { getTierColor, getTierName } from '../../utils/tierHelpers';
import { getModeConfig } from '../../utils/battleModeConfig';
import { workshopPath } from '../../utils/robotRoutes';
import type { TeamBattle, TeamBattleMember } from '../../utils/teamBattleApi';

/** Members not booked for the event: a team only fights a mode when every member is entered. */
function membersMissingEvent(team: TeamBattle, eventType: string): string[] {
  return team.members
    .filter((m) => !m.robot.subscriptions?.some((s) => s.eventType === eventType))
    .map((m) => m.robot.name);
}

interface TeamEvent {
  eventType: string;
  /** League standing; absent for tournaments. */
  league?: { tier: string | null; lp: number | null; wins: number; losses: number; draws: number };
}

function teamEvents(team: TeamBattle): TeamEvent[] {
  const size = `${team.teamSize}v${team.teamSize}`;
  const events: TeamEvent[] = [{
    eventType: `league_${size}`,
    league: { tier: team.teamLeague, lp: team.teamLp, wins: team.totalLeagueWins, losses: team.totalLeagueLosses, draws: team.totalLeagueDraws },
  }];
  if (team.teamSize === 2) {
    events.push({
      eventType: 'tag_team',
      league: { tier: team.tagTeamLeague, lp: team.tagTeamLp, wins: team.totalTagTeamWins, losses: team.totalTagTeamLosses, draws: team.totalTagTeamDraws },
    });
  }
  events.push({ eventType: `tournament_${size}` });
  return events;
}

function EventLine({ team, event }: { team: TeamBattle; event: TeamEvent }) {
  const config = getModeConfig(event.eventType);
  const missing = membersMissingEvent(team, event.eventType);
  const { league } = event;
  return (
    <li className="flex min-h-[28px] items-center gap-2 text-xs">
      <span className={`w-28 shrink-0 rounded px-1.5 py-0.5 text-center font-semibold ${config.badgeColor}`}>{config.eventLabel}</span>
      {missing.length > 0 ? (
        <span className="min-w-0 truncate text-warning" title={`Not booked: ${missing.join(', ')}`}>
          {missing.length === team.members.length ? 'No member booked' : `Not booked: ${missing.join(', ')}`}
        </span>
      ) : league ? (
        <span className="flex min-w-0 items-center gap-2">
          <span className={`font-semibold ${league.tier ? getTierColor(league.tier) : 'text-secondary'}`}>{getTierName(league.tier)}</span>
          <span className="truncate text-secondary">
            {league.wins}–{league.losses}–{league.draws} · {league.lp ?? '—'} LP
          </span>
        </span>
      ) : (
        <span className="text-success">Booked</span>
      )}
    </li>
  );
}

interface TeamBattleCardProps {
  team: TeamBattle;
  onDisband: () => void;
  onRename: () => void;
  onSwap: (member: TeamBattleMember) => void;
  onSwapPositions: () => void;
}

const ICON_BUTTON = 'flex min-h-[44px] min-w-[44px] items-center justify-center rounded text-secondary hover:bg-surface-elevated hover:text-white disabled:cursor-not-allowed disabled:opacity-40';

function TeamBattleCard({ team, onDisband, onRename, onSwap, onSwapPositions }: TeamBattleCardProps) {
  const combinedELO = team.members.reduce((sum, m) => sum + m.robot.elo, 0);
  const isLocked = team.isLockedForBattle;
  const members = [...team.members].sort((a, b) => a.slotIndex - b.slotIndex);
  const anyMissing = teamEvents(team).some((e) => membersMissingEvent(team, e.eventType).length > 0);

  return (
    <section className="rounded-lg border border-white/10 bg-surface px-4 py-3" aria-labelledby={`team-${team.id}`}>
      <div className="flex items-center gap-2">
        <h3 id={`team-${team.id}`} className="min-w-0 flex-1 truncate font-semibold text-white" title={team.teamName}>{team.teamName}</h3>
        <span className="hidden shrink-0 text-xs text-secondary sm:inline">ELO <span className="font-bold text-primary">{combinedELO.toLocaleString()}</span></span>
        <button type="button" onClick={onRename} className={`-my-2 ${ICON_BUTTON}`} title="Rename team" aria-label={`Rename ${team.teamName}`}>✏️</button>
        <button
          type="button"
          onClick={onDisband}
          disabled={isLocked}
          className={`-my-2 ${ICON_BUTTON}`}
          title={isLocked ? 'Cannot disband while battle is scheduled' : 'Disband team'}
          aria-label={`Disband ${team.teamName}`}
        >
          🗑️
        </button>
      </div>

      <p className="text-xs text-secondary sm:hidden">ELO <span className="font-bold text-primary">{combinedELO.toLocaleString()}</span></p>
      {isLocked && (
        <p className="mt-1 text-xs font-semibold text-warning">
          🔒 Members locked — battle scheduled{team.teamSize === 2 ? '. You can still swap Active and Reserve.' : ''}
        </p>
      )}

      <ul className="mt-2 space-y-1 text-sm">
        {members.map((member) => {
          const damaged = member.robot.currentHP < member.robot.maxHP;
          return (
            <li key={member.id} className="flex items-center gap-2">
              <span className="w-12 shrink-0 text-xs text-secondary sm:w-14">
                {team.teamSize === 2 ? (member.slotIndex === 0 ? 'Active' : 'Reserve') : `Slot ${member.slotIndex + 1}`}
              </span>
              <Link to={workshopPath(member.robot.id)} className="min-w-0 truncate text-primary hover:underline" title={member.robot.name}>{member.robot.name}</Link>
              <span className="hidden shrink-0 text-xs text-secondary sm:inline">{member.robot.elo.toLocaleString()}</span>
              {damaged && <span className="shrink-0 text-xs text-error" title="Needs repair">🔧</span>}
              <button
                type="button"
                onClick={() => onSwap(member)}
                disabled={isLocked}
                className="-my-1.5 ml-auto flex min-h-[36px] shrink-0 items-center rounded px-2 text-xs text-secondary hover:bg-surface-elevated hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                title={isLocked ? 'Cannot replace a member while a battle is scheduled' : 'Replace member'}
                aria-label={`Replace ${member.robot.name}`}
              >
                <span aria-hidden="true" className="sm:hidden">↻</span>
                <span aria-hidden="true" className="hidden sm:inline">Replace</span>
              </button>
            </li>
          );
        })}
      </ul>
      {team.teamSize === 2 && team.members.length === 2 && (
        <button
          type="button"
          onClick={onSwapPositions}
          className="mt-1 flex min-h-[36px] items-center gap-1 rounded px-2 text-xs text-secondary hover:bg-surface-elevated hover:text-white"
          title="Swap Active ↔ Reserve positions"
        >
          <span aria-hidden="true">⇅</span> Swap Active / Reserve
        </button>
      )}

      <ul className="mt-2 space-y-1 border-t border-white/5 pt-2" aria-label="Events">
        {teamEvents(team).map((event) => <EventLine key={event.eventType} team={team} event={event} />)}
      </ul>
      {anyMissing && (
        <p className="mt-1.5 text-xs text-tertiary">
          Every member must be booked for an event in the{' '}
          <Link to="/booking-office" className="text-primary hover:underline">Booking Office</Link>.
        </p>
      )}
    </section>
  );
}

export default TeamBattleCard;
