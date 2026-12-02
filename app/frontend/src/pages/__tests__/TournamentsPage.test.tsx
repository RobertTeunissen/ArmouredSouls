/**
 * /tournaments: one overview request; the running 1v1, 2v2 and 3v3
 * tournaments in a fixed order with the player's entries, a placeholder for a
 * type with none running, and this season's champions.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import TournamentsPage from '../TournamentsPage';
import type { CompletedTournament, PlayerTournamentOverview, RunningTournament } from '@shared/types';

const mockOverview = vi.fn<() => Promise<PlayerTournamentOverview>>();
vi.mock('../../utils/tournamentApi', () => ({
  getTournamentOverview: () => mockOverview(),
}));
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 1, username: 'me' } }),
}));

const running = (over: Partial<RunningTournament>): RunningTournament => ({
  id: 10, name: '1v1 Tournament #2', participantType: 'robot', status: 'active', currentRound: 2, maxRounds: 9,
  totalParticipants: 970, entries: [], notEntered: [], ...over,
});
const completed = (over: Partial<CompletedTournament>): CompletedTournament => ({
  id: 5, name: '1v1 Tournament #1', participantType: 'robot', totalParticipants: 613, completedAt: '2026-11-22T10:30:00.000Z',
  champion: { id: 70, name: 'Grendizer', stable: { id: 9, name: 'Super Robots' } }, ...over,
});

const renderPage = () => render(<MemoryRouter><TournamentsPage /></MemoryRouter>);

describe('TournamentsPage', () => {
  beforeEach(() => mockOverview.mockReset());

  it('shows the running tournaments 1v1, 2v2, 3v3 with the player\'s entries', async () => {
    mockOverview.mockResolvedValue({
      running: [
        running({ id: 12, name: '3v3 Tournament #3', participantType: 'team_3v3', currentRound: 8, maxRounds: 8, totalParticipants: 176 }),
        running({
          entries: [
            { id: 1, name: 'Bolt', status: 'in', nextOpponent: 'Grendizer', eliminatedInRound: null },
            { id: 2, name: 'Spark', status: 'bye', nextOpponent: null, eliminatedInRound: null },
            { id: 3, name: 'Cadet', status: 'out', nextOpponent: null, eliminatedInRound: 1 },
            { id: 4, name: 'Brute', status: 'out', nextOpponent: null, eliminatedInRound: 8 },
          ],
        }),
      ],
      completed: [],
    });

    renderPage();

    const headings = await screen.findAllByRole('heading', { level: 3 });
    expect(headings.map((h) => h.textContent)).toEqual(['1v1 Tournament#2970 entrants', '3v3 Tournament#3176 entrants']);

    const solo = screen.getByRole('region', { name: /1v1 Tournament/ });
    expect(within(solo).getByText('Round 2 of 9 · final in 7 days')).toBeInTheDocument();
    expect(within(solo).getByText('vs Grendizer')).toBeInTheDocument();
    expect(within(solo).getByText('bye this round')).toBeInTheDocument();
    expect(within(solo).getByText('Cadet (round 1), Brute (semi-finals)')).toBeInTheDocument();
    expect(within(solo).getByRole('link', { name: '1v1 Tournament #2 bracket' })).toHaveAttribute('href', '/tournaments/10');

    // No 2v2 running: a placeholder in its place.
    expect(screen.getByText('None running; the next one is drawn at the next tournament round.')).toBeInTheDocument();

    const trio = screen.getByRole('region', { name: /3v3 Tournament/ });
    expect(within(trio).getByText('Finals (round 8 of 8)')).toBeInTheDocument();
    expect(within(trio).getByText(/None of your teams entered/)).toBeInTheDocument();
    expect(within(trio).getByRole('link', { name: 'Booking Office' })).toHaveAttribute('href', '/booking-office');
  });

  it("lists this season's champions, linking the champion and marking the player's titles", async () => {
    mockOverview.mockResolvedValue({
      running: [],
      completed: [
        completed({}),
        completed({ id: 6, name: '2v2 Tournament #2', participantType: 'team_2v2', champion: { id: 80, name: 'Duo', stable: { id: 1, name: 'Mine' } } }),
        completed({ id: 7, name: '3v3 Tournament #1', participantType: 'team_3v3', champion: null }),
      ],
    });

    renderPage();

    const list = await screen.findByRole('list');
    const rows = within(list).getAllByRole('listitem');
    expect(within(rows[0]).getByRole('link', { name: '1v1 #1' })).toHaveAttribute('href', '/tournaments/5');
    expect(within(rows[0]).getByRole('link', { name: 'Grendizer' })).toHaveAttribute('href', '/robots/70');
    expect(rows[0]).toHaveTextContent('of Super Robots');
    expect(within(rows[0]).queryByText('Yours')).not.toBeInTheDocument();
    expect(within(rows[1]).getByRole('link', { name: 'Duo' })).toHaveAttribute('href', '/stables/1');
    expect(within(rows[1]).getByText('Yours')).toBeInTheDocument();
    expect(rows[2]).toHaveTextContent('No champion');
  });

  it('says when no tournament has finished yet', async () => {
    mockOverview.mockResolvedValue({ running: [], completed: [] });
    renderPage();
    expect(await screen.findByText('No tournament has finished yet this season.')).toBeInTheDocument();
    expect(screen.getAllByText('None running; the next one is drawn at the next tournament round.')).toHaveLength(3);
  });

  it('reports a failure and retries', async () => {
    mockOverview.mockRejectedValueOnce(new Error('boom')).mockResolvedValue({ running: [], completed: [] });
    renderPage();

    await userEvent.click(await screen.findByRole('button', { name: 'Retry' }));

    expect(await screen.findByText('No tournament has finished yet this season.')).toBeInTheDocument();
    expect(mockOverview).toHaveBeenCalledTimes(2);
  });
});
