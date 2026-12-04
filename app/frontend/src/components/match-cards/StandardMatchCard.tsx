import { Link } from 'react-router-dom';
import type { ScheduledMatch } from '../../utils/matchmakingApi';
import UpcomingMatchRow from './UpcomingMatchRow';

interface StandardMatchCardProps {
  match: ScheduledMatch;
  myRobot: { id: number; name: string; elo: number; userId: number };
  opponent: { id: number; name: string; elo: number; userId: number };
}

/** A scheduled 1v1 League or 1v1 Tournament match. */
function StandardMatchCard({ match, myRobot, opponent }: StandardMatchCardProps) {
  return (
    <UpcomingMatchRow
      event={{
        type: match.matchType ?? 'league_1v1',
        leagueTier: match.leagueType,
        tournamentName: match.tournamentName,
        round: match.tournamentRound,
        maxRounds: match.maxRounds,
      }}
      status="pending"
      scheduledFor={match.scheduledFor}
      elo={{ mine: myRobot.elo, theirs: opponent.elo }}
      matchup={(
        <>
          <span className="text-primary">{myRobot.name}</span>
          <span className="text-tertiary mx-1.5">vs</span>
          <Link
            to={`/robots/${opponent.id}`}
            className="text-foreground hover:text-primary hover:underline transition-colors"
          >
            {opponent.name}
          </Link>
        </>
      )}
    />
  );
}

export default StandardMatchCard;
