/**
 * My Teams (/team-battles): the stable's 2v2 and 3v3 teams on one page,
 * side by side on wide screens. Compact, like /tournaments.
 */
import TeamBattleManagementContent from '../components/team-battles/TeamBattleManagementContent';

function TeamBattlesPage() {
  return (
    <div className="min-h-screen bg-background text-white">
      <div className="container mx-auto space-y-5 px-4 py-6 pb-24 lg:pb-8">
        <header>
          <h1 className="text-2xl font-bold sm:text-3xl">🤝 My Teams</h1>
          <p className="mt-1 text-sm text-secondary">
            2v2 teams: 2v2 League, Tag Team, 2v2 Tournament · 3v3 teams: 3v3 League and Tournament
          </p>
        </header>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <TeamBattleManagementContent teamSize={2} />
          <TeamBattleManagementContent teamSize={3} />
        </div>
      </div>
    </div>
  );
}

export default TeamBattlesPage;
