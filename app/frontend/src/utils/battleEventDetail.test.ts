import { describe, expect, it } from 'vitest';
import { eventDetailText } from './battleEventDetail';

describe('eventDetailText', () => {
  it('is the tier for every league mode, KotH and Grand Melee included', () => {
    expect(eventDetailText({ type: 'league_1v1', leagueTier: 'silver' }, '1v1 League')).toBe('Silver');
    expect(eventDetailText({ type: 'league_3v3', leagueTier: 'gold' }, '3v3 League')).toBe('Gold');
    expect(eventDetailText({ type: 'koth', leagueTier: 'diamond' }, 'King of the Hill')).toBe('Diamond');
    expect(eventDetailText({ type: 'grand_melee', leagueTier: 'bronze' }, 'Grand Melee')).toBe('Bronze');
  });

  it('falls back to Bronze for tag team rows without a league', () => {
    expect(eventDetailText({ type: 'tag_team', leagueTier: null }, 'Tag Team')).toBe('Bronze');
  });

  it('shows nothing for placeholders that are not a tier', () => {
    expect(eventDetailText({ type: 'koth', leagueTier: 'koth' }, 'King of the Hill')).toBe('');
  });

  it('is the tournament number and round, without repeating the badge', () => {
    expect(eventDetailText(
      { type: 'tournament_2v2', tournamentName: '2v2 Tournament #2', round: 3, maxRounds: 3 },
      '2v2 Tournament',
    )).toBe('#2 • Finals');
    expect(eventDetailText(
      { type: 'tournament_1v1', tournamentName: 'Spring Cup', round: 1, maxRounds: 5 },
      '1v1 Tournament',
    )).toBe('Spring Cup • Round 1/5');
  });
});
