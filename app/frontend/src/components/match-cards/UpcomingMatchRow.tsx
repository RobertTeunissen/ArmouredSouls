/**
 * One row of Upcoming Matches, shared by every match card so all modes line
 * up in the same columns. Labelling follows the battle cards (Recent Battles,
 * Battle History): the badge names the event ("2v2 League", "King of the
 * Hill") and the text next to it is the detail (tier, or tournament number and
 * round). Desktop columns: mode icon, status, event + matchup, time, ELO,
 * bye reward.
 */
import type { ReactNode } from 'react';
import { formatDateTime, type ByeRewardStatus } from '../../utils/matchmakingApi';
import { getModeConfig } from '../../utils/battleModeConfig';
import { eventDetailText, type BattleEventFacts } from '../../utils/battleEventDetail';

export interface UpcomingMatchRowProps {
  /** What the badge and detail describe. */
  event: BattleEventFacts;
  status: 'pending' | 'bye';
  /** The matchup line, e.g. "Iron Warden vs Rustbucket". */
  matchup: ReactNode;
  scheduledFor: string;
  /** Mine and the opponent's (combined) ELO; absent for KotH, Grand Melee and byes. */
  elo?: { mine: number; theirs: number };
  /** A bye's reward. */
  byeReward?: { credits: number | null; status: ByeRewardStatus | undefined };
}

const STATUS_BADGE: Record<UpcomingMatchRowProps['status'], { label: string; className: string }> = {
  pending: { label: 'PENDING', className: 'bg-primary-dark/20 text-primary' },
  bye: { label: 'BYE', className: 'bg-yellow-500/20 text-warning' },
};

interface ByeRewardText {
  /** Desktop column: "₡12,000" over "expected reward". */
  amount: string;
  note: string;
  /** Mobile line: "Expected bye reward: ₡12,000". */
  sentence: string;
}

/** Expected or awarded amount; "pending" without one. Never a made-up ₡0. */
function byeRewardText(reward: UpcomingMatchRowProps['byeReward']): ByeRewardText | null {
  if (!reward) return null;
  if (reward.credits != null) {
    const amount = `₡${reward.credits.toLocaleString()}`;
    return reward.status === 'awarded'
      ? { amount, note: 'reward awarded', sentence: `Awarded bye reward: ${amount}` }
      : { amount, note: 'expected reward', sentence: `Expected bye reward: ${amount}` };
  }
  return reward.status === 'pending' ? { amount: '', note: 'reward pending', sentence: 'Bye reward pending' } : null;
}

function UpcomingMatchRow({ event, status, matchup, scheduledFor, elo, byeReward }: UpcomingMatchRowProps) {
  const modeConfig = getModeConfig(event.type);
  const detail = eventDetailText(event, modeConfig.eventLabel);
  const statusBadge = STATUS_BADGE[status];
  const reward = byeRewardText(byeReward);
  const time = formatDateTime(scheduledFor);

  const statusChip = (layoutClass: string): ReactNode => (
    <div className={`text-xs font-bold px-1.5 py-0.5 rounded ${layoutClass} ${statusBadge.className}`}>{statusBadge.label}</div>
  );
  const eventBadge = (layoutClass: string): ReactNode => (
    <span className={`flex-shrink-0 whitespace-nowrap text-xs px-1.5 py-0.5 rounded font-semibold ${layoutClass} ${modeConfig.badgeColor}`}>
      {modeConfig.eventLabel}
    </span>
  );

  return (
    <div
      className={`
        bg-surface-elevated border border-white/10 rounded-lg p-2 mb-1.5 min-h-[44px]
        border-l-4 ${modeConfig.borderColor}
      `}
    >
      {/* Desktop Layout */}
      <div className="hidden lg:flex items-center gap-3">
        <div className="flex-shrink-0 w-6 text-center text-base">{modeConfig.icon}</div>

        <div className="flex-shrink-0 w-20">{statusChip('text-center whitespace-nowrap')}</div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-0.5">
            {/* Fixed width (fits "King of the Hill") so the detail starts at the same x on every row. */}
            {eventBadge('w-32 text-center')}
            <div className="min-w-0 truncate text-xs text-secondary">{detail}</div>
          </div>
          <div className="font-medium text-xs truncate">{matchup}</div>
        </div>

        <div className="flex-shrink-0 w-32 text-xs text-secondary whitespace-nowrap">{time}</div>

        {/* ELO and bye reward: fixed slots, rendered even when empty, so every row keeps its columns. */}
        <div className="flex-shrink-0 w-28 text-center text-xs text-secondary whitespace-nowrap">
          {elo ? `${elo.mine} vs ${elo.theirs}` : ''}
        </div>

        <div className="flex-shrink-0 w-28 text-right text-xs whitespace-nowrap">
          {reward && (
            <>
              <div className="font-medium text-foreground">{reward.amount}</div>
              <div className="text-secondary">{reward.note}</div>
            </>
          )}
        </div>
      </div>

      {/* Mobile Layout */}
      <div className="lg:hidden">
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <div className="flex items-center gap-1.5">
            <span className="text-base">{modeConfig.icon}</span>
            {statusChip('')}
          </div>
          <div className="text-xs text-secondary whitespace-nowrap">{time}</div>
        </div>

        <div className="flex items-center gap-2 mb-1.5">
          {eventBadge('')}
          <span className="min-w-0 truncate text-xs text-secondary">{detail}</span>
        </div>

        <div className="text-sm font-medium break-words">{matchup}</div>

        {(elo || reward) && (
          <div className="flex flex-wrap justify-between gap-2 text-xs mt-1.5">
            {elo && (
              <div>
                <span className="text-tertiary">ELO: </span>
                <span className="text-foreground">{elo.mine}</span>
                <span className="text-tertiary"> vs </span>
                <span className="text-foreground">{elo.theirs}</span>
              </div>
            )}
            {reward && (
              <div className="font-medium text-foreground">{reward.sentence}</div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default UpcomingMatchRow;
