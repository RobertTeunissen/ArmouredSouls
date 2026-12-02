/**
 * Dashboard tournament card: reads the tournament overview and lists the
 * player's entries per running tournament; tournaments without any are hidden.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ActiveTournamentCard from '../ActiveTournamentCard';
import type { PlayerTournamentOverview } from '@shared/types';

const mockOverview = vi.fn<() => Promise<PlayerTournamentOverview>>();
vi.mock('../../utils/tournamentApi', () => ({ getTournamentOverview: () => mockOverview() }));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 1 } }) }));

const base = { status: 'active' as const, currentRound: 3, maxRounds: 5, totalParticipants: 32, notEntered: [] };

describe('ActiveTournamentCard', () => {
  beforeEach(() => mockOverview.mockReset());

  it("lists the player's entries and unentered robots, and skips tournaments without entries", async () => {
    mockOverview.mockResolvedValue({
      running: [
        {
          ...base, id: 1, name: '1v1 Tournament #4', participantType: 'robot',
          entries: [
            { id: 10, name: 'Bolt', status: 'in', nextOpponent: 'Crusher', eliminatedInRound: null },
            { id: 11, name: 'Spark', status: 'bye', nextOpponent: null, eliminatedInRound: null },
            { id: 12, name: 'Cadet', status: 'out', nextOpponent: null, eliminatedInRound: 1 },
          ],
          notEntered: [{ id: 13, name: 'Idle' }],
        },
        { ...base, id: 2, name: '2v2 Tournament #2', participantType: 'team_2v2', entries: [] },
      ],
      completed: [],
    });

    render(<MemoryRouter><ActiveTournamentCard /></MemoryRouter>);

    expect(await screen.findByText('1v1 Tournament #4')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /1v1 Tournament #4/ })).toHaveAttribute('href', '/tournaments/1');
    expect(screen.getByText('Crusher')).toBeInTheDocument();
    expect(screen.getByText('Bye')).toBeInTheDocument();
    expect(screen.getByText('Cadet')).toHaveClass('line-through');
    expect(screen.getByText(/2 active, 1 eliminated/)).toBeInTheDocument();
    expect(screen.getByText('not registered')).toBeInTheDocument();
    expect(screen.queryByText('2v2 Tournament #2')).not.toBeInTheDocument();
  });

  it('renders nothing without entries, and a retry on failure', async () => {
    mockOverview.mockResolvedValueOnce({ running: [], completed: [] });
    const { container, unmount } = render(<MemoryRouter><ActiveTournamentCard /></MemoryRouter>);
    await vi.waitFor(() => expect(mockOverview).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
    unmount();

    mockOverview.mockRejectedValueOnce(new Error('boom'));
    render(<MemoryRouter><ActiveTournamentCard /></MemoryRouter>);
    expect(await screen.findByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });
});
