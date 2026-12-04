import type { ScheduledMatch } from '../../utils/matchmakingApi';
import type { ByeCardSubject } from './bye-match-data';
import UpcomingMatchRow from './UpcomingMatchRow';

interface ByeMatchCardProps {
  match: ScheduledMatch;
  subject: ByeCardSubject;
}

function getSubjectLabel(subject: ByeCardSubject): string {
  if (subject.kind !== 'team') return subject.name;
  if (subject.memberNames.length === 0) return subject.name;
  return `${subject.name} (${subject.memberNames.join(', ')})`;
}

/** A scheduled bye in any mode: the robot or team that advances without an opponent, and its reward. */
function ByeMatchCard({ match, subject }: ByeMatchCardProps) {
  const isTeamMode = match.matchType === 'league_2v2' || match.matchType === 'league_3v3' || match.matchType === 'tag_team';
  return (
    <UpcomingMatchRow
      event={{
        type: match.matchType,
        leagueTier: isTeamMode ? (match.teamBattleLeague ?? match.leagueType) : match.leagueType,
        tournamentName: match.tournamentName,
        round: match.tournamentRound ?? match.currentRound,
        maxRounds: match.maxRounds,
      }}
      status="bye"
      scheduledFor={match.scheduledFor}
      byeReward={{ credits: match.byeRewardCredits ?? null, status: match.byeRewardStatus }}
      matchup={(
        <>
          <span className="text-primary">{getSubjectLabel(subject)}</span>
          <span className="text-tertiary mx-1.5">•</span>
          <span className="text-secondary">No opponent — walkover</span>
        </>
      )}
    />
  );
}

export default ByeMatchCard;
