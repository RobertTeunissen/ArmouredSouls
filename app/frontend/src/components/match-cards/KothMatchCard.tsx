import type { ScheduledMatch } from '../../utils/matchmakingApi';
import UpcomingMatchRow from './UpcomingMatchRow';

interface KothMatchCardProps {
  match: ScheduledMatch;
  myUserId?: number;
  perspectiveRobotId?: number;
}

/** A scheduled King of the Hill or Grand Melee match: the viewer's robot and the field size. */
function KothMatchCard({ match, myUserId, perspectiveRobotId }: KothMatchCardProps) {
  const participants = match.kothParticipants || [];
  const participantCount = match.kothParticipantCount ?? participants.length;

  const myRobot = perspectiveRobotId != null
    ? participants.find(participant => participant.id === perspectiveRobotId)
    : myUserId != null
      ? participants.find(participant => participant.userId === myUserId)
      : undefined;

  return (
    <UpcomingMatchRow
      event={{ type: match.matchType ?? 'koth', leagueTier: match.leagueType }}
      status="pending"
      scheduledFor={match.scheduledFor}
      matchup={myRobot ? (
        <>
          <span className="text-primary">{myRobot.name}</span>
          <span className="text-secondary mx-1.5">• {participantCount} robots</span>
        </>
      ) : participantCount > 0 ? (
        <span className="text-secondary">{participantCount} robots</span>
      ) : null}
    />
  );
}

export default KothMatchCard;
