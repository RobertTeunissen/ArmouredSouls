/**
 * Robot card, shared by the dashboard (owner) and the public stable roster.
 *
 * Both show the name, ELO, the robot's tier in every mode it plays and its
 * last battles across all modes (this season; ELO is one rating per robot).
 * The owner card adds battle readiness, whether the robot needs repair and
 * its loadout, and opens the Workshop; the public card adds fame and opens
 * the robot's public profile.
 */
import { useNavigate } from 'react-router-dom';
import RobotImage from './RobotImage';
import { ModeStrip } from './stable-view/ModeStrip';
import { FormStrip } from './robot-profile/FormStrip';
import { liveModeCells } from '../utils/stableViewFormat';
import { formItems } from '../utils/robotProfileFormat';
import { getOwnerBattleReadiness } from '../utils/robot-battle-readiness';
import { workshopPath } from '../utils/robotRoutes';
import type { PublicRobotStanding, RecentResult } from '@shared/types';

interface CardRobotBase {
  id: number;
  name: string;
  imageUrl?: string | null;
  elo: number;
}

/** Owner-only fields: never present on the public payload. */
export interface OwnerCardRobot extends CardRobotBase {
  currentHP: number;
  maxHP: number;
  loadoutType: string;
  mainWeaponId: number | null;
  offhandWeaponId: number | null;
  mainWeapon?: { weapon: { name: string } } | null;
  offhandWeapon?: { weapon: { name: string } } | null;
}

export interface PublicCardRobot extends CardRobotBase {
  fame: number;
}

type RobotDashboardCardProps = {
  /** Played tiered standings; undefined while loading. */
  standings?: readonly PublicRobotStanding[];
  /** The robot's own last battles, newest first; undefined while loading. */
  form?: readonly RecentResult[];
} & ({ variant?: 'owner'; robot: OwnerCardRobot } | { variant: 'public'; robot: PublicCardRobot });

function loadoutText(robot: OwnerCardRobot): string {
  const names = [robot.mainWeapon?.weapon.name, robot.offhandWeapon?.weapon.name].filter(Boolean);
  return names.length > 0 ? names.join(' + ') : 'No weapon equipped';
}

function OwnerStatus({ robot }: { robot: OwnerCardRobot }) {
  const readiness = getOwnerBattleReadiness(robot);
  const notReady = readiness !== undefined && !readiness.isReady;
  const needsRepair = robot.currentHP < robot.maxHP;
  if (!notReady && !needsRepair) return null;
  return (
    <div className="mt-0.5 space-y-0.5 text-xs font-semibold">
      {notReady && <p className="text-warning">⚠ Not battle ready: {readiness.warnings.join(', ').toLowerCase()}</p>}
      {needsRepair && <p className="text-error">🔧 Needs repair</p>}
    </div>
  );
}

function RobotDashboardCard(props: RobotDashboardCardProps) {
  const { robot, standings, form: results } = props;
  const navigate = useNavigate();
  const owner = props.variant !== 'public';
  const href = owner ? workshopPath(robot.id) : `/robots/${robot.id}`;
  const form = results ? formItems(results, robot.id) : [];

  return (
    <div
      role="link"
      tabIndex={0}
      aria-label={owner ? `${robot.name}, open in the Workshop` : `${robot.name}, open the robot profile`}
      onClick={() => navigate(href)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          navigate(href);
        }
      }}
      className="cursor-pointer rounded-lg border border-white/10 bg-surface p-3 transition-all duration-200 hover:border-primary hover:shadow-lg"
    >
      {/* Phones: the details use the full card width under the picture row, so the
          six-mode strip fits at 320 px even inside a padded section (/stables). */}
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2">
        <div className="sm:row-span-2">
          <div className="sm:hidden"><RobotImage imageUrl={robot.imageUrl ?? null} robotName={robot.name} size="small" /></div>
          <div className="hidden sm:block"><RobotImage imageUrl={robot.imageUrl ?? null} robotName={robot.name} size="medium" /></div>
        </div>

        <div className="min-w-0">
          {/* Two lines before truncating: generated names are long ("WimpBot Guardian Spark 3"). */}
          <h3 className="line-clamp-2 break-words text-base font-semibold leading-snug text-white" title={robot.name}>{robot.name}</h3>
          <p className="mt-0.5 text-xs text-secondary">
            ELO <span className="font-bold text-primary">{robot.elo.toLocaleString()}</span>
            {props.variant === 'public' && (
              <> · Fame <span className="font-bold text-warning">{props.robot.fame.toLocaleString()}</span></>
            )}
          </p>
          {props.variant !== 'public' && <OwnerStatus robot={props.robot} />}
        </div>

        <div className="col-span-2 min-w-0 space-y-2 sm:col-span-1 sm:col-start-2">
          <ModeStrip cells={liveModeCells(standings)} showLabels />

          <div className="flex items-center gap-2 text-xs">
            <span className="text-secondary">Last {form.length || 5}</span>
            {form.length > 0 ? <FormStrip form={form} /> : <span className="text-tertiary">no battles yet</span>}
          </div>

          {props.variant !== 'public' && (
            <p className="truncate text-xs text-secondary" title={loadoutText(props.robot)}>{loadoutText(props.robot)}</p>
          )}
        </div>
      </div>
    </div>
  );
}

export default RobotDashboardCard;
