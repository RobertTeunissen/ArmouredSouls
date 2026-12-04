/**
 * Shared battle mode configuration — defines icons, labels, badge colors, and border colors
 * for each battle mode. Used by BOTH upcoming match cards and battle history cards to ensure
 * visual consistency across the app.
 */

export interface BattleModeConfig {
  icon: string;
  /** The event the battle belongs to, as a player names it (badge on battle and match cards). */
  eventLabel: string;
  badgeColor: string;
  borderColor: string;
}

export type BattleModeType =
  | 'league_1v1'
  | 'league_2v2'
  | 'league_3v3'
  | 'tag_team'
  | 'tournament_1v1'
  | 'tournament_2v2'
  | 'tournament_3v3'
  | 'koth'
  | 'grand_melee';

export const BATTLE_MODE_CONFIG: Record<BattleModeType, BattleModeConfig> = {
  league_1v1: {
    icon: '⚔️',
    eventLabel: '1v1 League',
    badgeColor: 'bg-blue-400/20 text-blue-400',
    borderColor: 'border-l-primary',
  },
  league_2v2: {
    icon: '⚔️',
    eventLabel: '2v2 League',
    badgeColor: 'bg-emerald-400/20 text-emerald-400',
    borderColor: 'border-l-emerald-400',
  },
  league_3v3: {
    icon: '⚔️',
    eventLabel: '3v3 League',
    badgeColor: 'bg-violet-400/20 text-violet-400',
    borderColor: 'border-l-violet-400',
  },
  tag_team: {
    icon: '🤝',
    eventLabel: 'Tag Team',
    badgeColor: 'bg-amber-400/20 text-amber-400',
    borderColor: 'border-l-[#f0a030]',
  },
  tournament_1v1: {
    icon: '🏆',
    eventLabel: '1v1 Tournament',
    badgeColor: 'bg-warning/20 text-warning',
    borderColor: 'border-l-warning',
  },
  tournament_2v2: {
    icon: '🏆',
    eventLabel: '2v2 Tournament',
    badgeColor: 'bg-warning/20 text-warning',
    borderColor: 'border-l-warning',
  },
  tournament_3v3: {
    icon: '🏆',
    eventLabel: '3v3 Tournament',
    badgeColor: 'bg-warning/20 text-warning',
    borderColor: 'border-l-warning',
  },
  koth: {
    icon: '👑',
    eventLabel: 'King of the Hill',
    badgeColor: 'bg-orange-400/20 text-orange-400',
    borderColor: 'border-l-orange-500',
  },
  grand_melee: {
    icon: '💀',
    eventLabel: 'Grand Melee',
    badgeColor: 'bg-red-400/20 text-red-400',
    borderColor: 'border-l-red-500',
  },
};

/**
 * Get the mode config for a given battle type string.
 * Falls back to league_1v1 for unknown types.
 */
export function getModeConfig(battleType: string | null | undefined): BattleModeConfig {
  if (!battleType) return BATTLE_MODE_CONFIG.league_1v1;

  // Direct match
  if (battleType in BATTLE_MODE_CONFIG) {
    return BATTLE_MODE_CONFIG[battleType as BattleModeType];
  }

  // Infer from partial strings
  if (battleType.includes('tournament')) {
    if (battleType.includes('3v3')) return BATTLE_MODE_CONFIG.tournament_3v3;
    if (battleType.includes('2v2')) return BATTLE_MODE_CONFIG.tournament_2v2;
    return BATTLE_MODE_CONFIG.tournament_1v1;
  }
  if (battleType.includes('tag_team')) return BATTLE_MODE_CONFIG.tag_team;
  if (battleType.includes('koth')) return BATTLE_MODE_CONFIG.koth;
  if (battleType.includes('grand_melee')) return BATTLE_MODE_CONFIG.grand_melee;
  if (battleType.includes('3v3')) return BATTLE_MODE_CONFIG.league_3v3;
  if (battleType.includes('2v2')) return BATTLE_MODE_CONFIG.league_2v2;

  return BATTLE_MODE_CONFIG.league_1v1;
}

/**
 * Outcome badge styling — used by both CompactBattleCard and any history card.
 */
export const OUTCOME_BADGE_CONFIG = {
  win: { label: 'WIN', badgeColor: 'bg-success/20 text-success' },
  loss: { label: 'LOSS', badgeColor: 'bg-error/20 text-error' },
  draw: { label: 'DRAW', badgeColor: 'bg-tertiary/20 text-tertiary' },
} as const;
