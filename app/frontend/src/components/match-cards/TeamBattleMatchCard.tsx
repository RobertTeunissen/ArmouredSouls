import type { ScheduledMatch } from '../../utils/matchmakingApi';
import UpcomingMatchRow from './UpcomingMatchRow';

interface TeamBattleMatchCardProps {
  match: ScheduledMatch;
  myUserId?: number;
  perspectiveTeamId?: number;
}

/** A scheduled 2v2/3v3 League, Tag Team or 2v2/3v3 Tournament match, from the viewer's team. */
function TeamBattleMatchCard({ match, myUserId, perspectiveTeamId }: TeamBattleMatchCardProps) {
  const team1 = match.teamBattleTeam1;
  const team2 = match.teamBattleTeam2;
  if (!team1 || !team2) return null;

  const isMyTeam1 = perspectiveTeamId != null
    ? team1.id === perspectiveTeamId
    : team1.members.some(member => member.userId === myUserId);
  const myTeam = isMyTeam1 ? team1 : team2;
  const opponentTeam = isMyTeam1 ? team2 : team1;

  return (
    <UpcomingMatchRow
      event={{
        type: match.matchType,
        leagueTier: match.teamBattleLeague,
        tournamentName: match.tournamentName,
        round: match.tournamentRound,
        maxRounds: match.maxRounds,
      }}
      status="pending"
      scheduledFor={match.scheduledFor}
      elo={{ mine: myTeam.combinedELO, theirs: opponentTeam.combinedELO }}
      matchup={(
        <>
          <span className="text-primary">{myTeam.teamName}</span>
          <span className="text-tertiary mx-1.5">vs</span>
          <span className="text-foreground">{opponentTeam.teamName}</span>
        </>
      )}
    />
  );
}

export default TeamBattleMatchCard;
