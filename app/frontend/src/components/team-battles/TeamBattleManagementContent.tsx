import { useState } from 'react';
import { useApiQuery } from '../../hooks/useApiQuery';
import { useAuth } from '../../contexts/AuthContext';
import { useStableOverview } from '../../hooks/useSubscriptions';
import ConfirmationModal from '../ConfirmationModal';
import TeamBattleCard from './TeamBattleCard';
import RegisterTeamModal from './RegisterTeamModal';
import RenameTeamModal from './RenameTeamModal';
import SwapMemberModal from './SwapMemberModal';
import { ApiError, apiErrorMessage } from '../../utils/ApiError';
import {
  getMyTeamBattles,
  disbandTeamBattle,
  type TeamBattle,
  type TeamBattleMember,
} from '../../utils/teamBattleApi';

interface TeamBattleManagementContentProps {
  teamSize: 2 | 3;
}

/**
 * One team size's section on /team-battles: its teams with members, events
 * and CRUD actions.
 * Requirements: R9.8, R9.10, R9.18
 */
function TeamBattleManagementContent({ teamSize }: TeamBattleManagementContentProps) {
  const { user } = useAuth();
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [teamToDisband, setTeamToDisband] = useState<TeamBattle | null>(null);
  const [disbanding, setDisbanding] = useState(false);
  const [teamToRename, setTeamToRename] = useState<TeamBattle | null>(null);
  const [teamToSwap, setTeamToSwap] = useState<{ team: TeamBattle; member: TeamBattleMember } | null>(null);
  const { data: stableOverview, refetch: refetchOverview } = useStableOverview();

  const modeLabel = `${teamSize}v${teamSize}`;

  // Get all robots in the stable for team registration (subscriptions are independent of team formation)
  const allRobots = stableOverview?.robots ?? [];

  // A 401 ends the session in the API client; this screen only reports other failures.
  const teamsQuery = useApiQuery(
    (signal) => getMyTeamBattles(teamSize, signal),
    [teamSize],
    { enabled: Boolean(user) },
  );
  const teams = teamsQuery.data ?? [];
  const setTeams = teamsQuery.setData;
  const fetchTeams = teamsQuery.refetch;
  const loading = teamsQuery.loading && teamsQuery.data === null;
  const error = apiErrorMessage(teamsQuery.error, `Failed to load ${modeLabel} teams`);

  const handleDisband = async () => {
    if (!teamToDisband) return;
    try {
      setDisbanding(true);
      await disbandTeamBattle(teamToDisband.id);
      setTeams(teams.filter((t) => t.id !== teamToDisband.id));
      setTeamToDisband(null);
    } catch (err: unknown) {
      const message = err instanceof ApiError ? err.message : undefined;
      alert(message || 'Failed to disband team');
    } finally {
      setDisbanding(false);
    }
  };

  const handleRegisterComplete = () => {
    setShowRegisterModal(false);
    fetchTeams();
    refetchOverview();
  };

  const handleSwapComplete = () => {
    setTeamToSwap(null);
    fetchTeams();
    refetchOverview();
  };

  const handleRenameComplete = () => {
    setTeamToRename(null);
    fetchTeams();
  };

  if (!user) return null;

  const canRegister = allRobots.length >= teamSize;

  return (
    <section aria-labelledby={`teams-${modeLabel}-heading`}>
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 id={`teams-${modeLabel}-heading`} className="text-lg font-bold">
          {modeLabel} teams{teams.length > 0 && <span className="ml-1.5 text-sm font-normal text-secondary">{teams.length}</span>}
        </h2>
        <button
          type="button"
          onClick={() => setShowRegisterModal(true)}
          disabled={!canRegister}
          title={canRegister ? undefined : `You need at least ${teamSize} robots to form a ${modeLabel} team`}
          className="min-h-[44px] rounded-md bg-surface-elevated px-3 text-sm font-semibold text-primary hover:bg-primary/20 disabled:cursor-not-allowed disabled:opacity-50"
        >
          + New {modeLabel} team
        </button>
      </div>

      {loading && <p className="rounded-lg bg-surface px-4 py-3 text-sm text-secondary">Loading teams…</p>}

      {error && <p className="rounded-lg border border-error/50 bg-error/10 px-4 py-3 text-sm text-error">{error}</p>}

      {!loading && !error && teams.length === 0 && (
        <p className="rounded-lg border border-dashed border-white/10 px-4 py-3 text-sm text-secondary">
          No {modeLabel} team yet.{' '}
          {canRegister
            ? `Pick ${teamSize} of your robots to form one.`
            : `A team needs ${teamSize} robots; you have ${allRobots.length}.`}
        </p>
      )}

      {!loading && !error && teams.length > 0 && (
        <div className="space-y-3">
          {teams.map((team) => (
            <TeamBattleCard
              key={team.id}
              team={team}
              onDisband={() => setTeamToDisband(team)}
              onRename={() => setTeamToRename(team)}
              onSwap={(member) => setTeamToSwap({ team, member })}
              onSwapPositions={async () => {
                try {
                  const { swapTeamBattlePositions } = await import('../../utils/teamBattleApi');
                  await swapTeamBattlePositions(team.id);
                  fetchTeams();
                } catch (err: unknown) {
                  const message = err instanceof ApiError ? err.message : 'Failed to swap positions';
                  alert(message);
                }
              }}
            />
          ))}
        </div>
      )}

      {/* Register Team Modal */}
      {showRegisterModal && (
        <RegisterTeamModal
          teamSize={teamSize}
          candidateRobots={allRobots}
          existingTeams={teams}
          onClose={() => setShowRegisterModal(false)}
          onComplete={handleRegisterComplete}
        />
      )}

      {/* Rename Modal */}
      {teamToRename && (
        <RenameTeamModal
          team={teamToRename}
          onClose={() => setTeamToRename(null)}
          onComplete={handleRenameComplete}
        />
      )}

      {/* Swap Member Modal */}
      {teamToSwap && (
        <SwapMemberModal
          team={teamToSwap.team}
          memberToSwap={teamToSwap.member}
          candidateRobots={allRobots}
          existingTeams={teams}
          onClose={() => setTeamToSwap(null)}
          onComplete={handleSwapComplete}
        />
      )}

      {/* Disband Confirmation Modal */}
      {teamToDisband && (
        <ConfirmationModal
          title={`Disband ${modeLabel} Team`}
          message={`Are you sure you want to disband "${teamToDisband.teamName}"? This action cannot be undone. The team's league progress will be lost.`}
          confirmLabel="Disband Team"
          cancelLabel="Cancel"
          onConfirm={handleDisband}
          onCancel={() => setTeamToDisband(null)}
          isDestructive={true}
          isLoading={disbanding}
        />
      )}
    </section>
  );
}


export default TeamBattleManagementContent;
