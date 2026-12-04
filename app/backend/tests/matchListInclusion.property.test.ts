import * as fc from 'fast-check';
import prisma from '../src/lib/prisma';
import request from 'supertest';
import express from 'express';
import cors from 'cors';
import jwt from 'jsonwebtoken';
import matchesRoutes from '../src/routes/matches';
import { errorHandler } from '../src/middleware/errorHandler';
import { battleLogFixture } from './helpers/battleLogFixture';

/** The fields of `GET /api/matches/upcoming` rows these tests read. */
interface ResponseMatch {
  id: number;
  matchType: string;
  teamBattleTeam1: { members: unknown[]; combinedELO: number; [field: string]: unknown };
  teamBattleTeam2: { members: unknown[]; combinedELO: number; [field: string]: unknown };
  [field: string]: unknown;
}


const app = express();

app.use(cors());
app.use(express.json());
app.use('/api/matches', matchesRoutes);

// Spec #51: without the errorHandler mounted, a thrown AppError falls through
// to Express's default handler, which sends the right status with an EMPTY
// body. That is why these suites saw 400 but no `body.error` or `body.code`.
app.use(errorHandler);

// Test configuration
const NUM_RUNS = 10;

/**
 * Property 25: Match List Inclusion
 * **Validates: Requirements 9.4, 9.5**
 * 
 * For any player's upcoming matches and battle history, tag team matches should be 
 * included alongside 1v1 matches with appropriate indicators.
 */
describe('Feature: tag-team-matches, Property 25: Match List Inclusion', () => {
  let testUserId: number;
  let testToken: string;

  beforeAll(async () => {
    // Create test user
    const user = await prisma.user.create({
      data: {
        username: `match_list_test_${Date.now()}`,
        passwordHash: 'hashedpassword',
        currency: 1000000,
      },
    });
    testUserId = user.id;
    testToken = jwt.sign(
      { userId: user.id, username: user.username, role: 'user' },
      process.env.JWT_SECRET || 'test-secret'
    );
  });

  afterEach(async () => {
    // Clean up test data after each test
    await prisma.battleParticipant.deleteMany({
      where: { robot: { userId: testUserId } },
    });
    await prisma.battle.deleteMany({
      where: {
        participants: { some: { robot: { userId: testUserId } } },
      },
    });
    const userTeamIds = (await prisma.teamBattle.findMany({
      where: { stableId: testUserId },
      select: { id: true },
    })).map(t => t.id);
    if (userTeamIds.length > 0) {
      await prisma.scheduledMatchParticipant.deleteMany({
        where: { participantType: 'team', participantId: { in: userTeamIds } },
      });
    }
    const userRobotIds = (await prisma.robot.findMany({
      where: { userId: testUserId },
      select: { id: true },
    })).map(r => r.id);
    if (userRobotIds.length > 0) {
      await prisma.scheduledMatchParticipant.deleteMany({
        where: { participantType: 'robot', participantId: { in: userRobotIds } },
      });
    }
    await prisma.scheduledMatch.deleteMany({
      where: {
        participants: { some: { participantId: { in: [...userTeamIds, ...userRobotIds] } } },
      },
    });
    await prisma.teamBattleMember.deleteMany({ where: { team: { stableId: testUserId } } });
    await prisma.teamBattle.deleteMany({ where: { stableId: testUserId } });
    await prisma.weaponInventory.deleteMany({ where: { userId: testUserId } });
    await prisma.robot.deleteMany({ where: { userId: testUserId } });
  });

  afterAll(async () => {
    // Final cleanup of user
    await prisma.user.deleteMany({ where: { id: testUserId } });
    await prisma.$disconnect();
  });

  it('should include tag team matches in upcoming matches list with tag_team indicator', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          numRobots: fc.integer({ min: 2, max: 4 }),
          numTeams: fc.integer({ min: 1, max: 2 }),
          num1v1Matches: fc.integer({ min: 0, max: 2 }),
          numTagTeamMatches: fc.integer({ min: 0, max: 2 }),
        }),
        async (config) => {
          // Get a weapon from the database
          const weapon = await prisma.weapon.findFirst();
          if (!weapon) {
            throw new Error('No weapons found in database. Run seed first.');
          }

          // Create robots
          const robots = [];
          for (let i = 0; i < config.numRobots; i++) {
            const robot = await prisma.robot.create({
              data: {
                userId: testUserId,
                name: `Test Robot ${Date.now()}_${i}`,
                elo: 1200,
                currentHP: 100,
                maxHP: 100,
                currentShield: 10,
                maxShield: 10,
                yieldThreshold: 20,
              },
            });

            // Create and equip weapon
            const weaponInv = await prisma.weaponInventory.create({
              data: {
                userId: testUserId,
                weaponId: weapon.id,
                pricePaid: 0,
              },
            });

            await prisma.robot.update({
              where: { id: robot.id },
              data: { mainWeaponId: weaponInv.id },
            });

            robots.push(robot);
          }

          // Create tag teams (using TeamBattle with teamSize=2)
          const teams = [];
          for (let i = 0; i < Math.min(config.numTeams, Math.floor(robots.length / 2)); i++) {
            const team = await prisma.teamBattle.create({
              data: {
                stableId: testUserId,
                teamSize: 2,
                teamName: `Test Tag Team ${i}`,
                members: {
                  create: [
                    { robotId: robots[i * 2].id, slotIndex: 0 },
                    { robotId: robots[i * 2 + 1].id, slotIndex: 1 },
                  ],
                },
              },
            });
            teams.push(team);
          }

          // Create 1v1 scheduled matches
          const scheduledMatches = [];
          for (let i = 0; i < Math.min(config.num1v1Matches, robots.length - 1); i++) {
            const match = await prisma.scheduledMatch.create({
              data: {
                matchType: 'league_1v1',
                leagueType: 'bronze',
                scheduledFor: new Date(Date.now() + 1000 * 60 * 60), // 1 hour from now
                participants: {
                  create: [
                    { participantType: 'robot', participantId: robots[i].id, slot: 1 },
                    { participantType: 'robot', participantId: robots[i + 1].id, slot: 2 },
                  ],
                },
              },
            });
            scheduledMatches.push(match);
          }

          // Create tag team scheduled matches
          const tagTeamMatches = [];
          if (teams.length >= 2) {
            for (let i = 0; i < Math.min(config.numTagTeamMatches, teams.length - 1); i++) {
              const match = await prisma.scheduledMatch.create({
                data: {
                  matchType: 'tag_team',
                  leagueType: 'bronze',
                  leagueInstanceId: 'bronze_1',
                  scheduledFor: new Date(Date.now() + 1000 * 60 * 60), // 1 hour from now
                  participants: {
                    create: [
                      { participantType: 'team', participantId: teams[i].id, slot: 1 },
                      { participantType: 'team', participantId: teams[i + 1].id, slot: 2 },
                    ],
                  },
                },
              });
              tagTeamMatches.push(match);
            }
          }

          // Fetch upcoming matches via API
          const response = await request(app)
            .get('/api/matches/upcoming')
            .set('Authorization', `Bearer ${testToken}`);

          expect(response.status).toBe(200);
          expect(response.body.matches).toBeDefined();
          expect(Array.isArray(response.body.matches)).toBe(true);

          // Scoped to the ids this iteration created.
          //
          // Two things were wrong. `matchType` is the unified `scheduled_matches_v2`
          // discriminator, so a 1v1 league match is 'league_1v1' and not 'league' —
          // filtering on 'league' matched nothing, so the count assertion held only
          // while the fixture created zero 1v1 matches. And counting every match of a
          // type in the response makes the property depend on ambient rows: any other
          // upcoming match this stable has, from another mode or an earlier iteration,
          // is counted too.
          const createdIds = new Set<number>([
            ...scheduledMatches.map((m) => m.id),
            ...tagTeamMatches.map((m) => m.id),
          ]);
          const ours = (response.body.matches as ResponseMatch[]).filter((m) => createdIds.has(m.id));

          const leagueMatchesInResponse = ours.filter(
            (m) => m.matchType === 'league_1v1'
          );
          expect(leagueMatchesInResponse.length).toBe(scheduledMatches.length);

          // Verify all scheduled tag team matches are included with tag_team indicator
          const tagTeamMatchesInResponse = ours.filter(
            (m) => m.matchType === 'tag_team'
          );
          expect(tagTeamMatchesInResponse.length).toBe(tagTeamMatches.length);

          // Verify tag team matches have proper structure.
          //
          // The response shape is `teamBattleTeam1`/`teamBattleTeam2`, each with a
          // `members` array ordered by `slotIndex`. This asserted `team1`/`team2` with
          // `activeRobot`/`reserveRobot`, which is the pre-unification shape from when
          // Tag Team was its own entity; it is now a combat mode on TeamBattle, whose
          // roster is `members[]`. `matchmakingApi.ts` and `TeamBattleMatchCard.tsx`
          // read the current shape.
          tagTeamMatchesInResponse.forEach((match) => {
            expect(match.matchType).toBe('tag_team');
            expect(match.teamBattleTeam1).toBeDefined();
            expect(match.teamBattleTeam2).toBeDefined();
            expect(match.teamBattleTeam1.members).toHaveLength(2);
            expect(match.teamBattleTeam2.members).toHaveLength(2);
            expect(match.teamBattleTeam1.combinedELO).toBeDefined();
            expect(match.teamBattleTeam2.combinedELO).toBeDefined();
          });

          // `total` and the per-type counters cover every upcoming match for this
          // stable across all nine modes plus tournaments, so they are lower bounds.
          expect(response.body.leagueMatches).toBeGreaterThanOrEqual(scheduledMatches.length);
          expect(response.body.tagTeamMatches).toBeGreaterThanOrEqual(tagTeamMatches.length);
          expect(response.body.total).toBeGreaterThanOrEqual(
            scheduledMatches.length + tagTeamMatches.length,
          );

          // Clean up
          await prisma.scheduledMatchParticipant.deleteMany({
            where: { scheduledMatchId: { in: [...tagTeamMatches.map(m => m.id), ...scheduledMatches.map(m => m.id)] } },
          });
          await prisma.scheduledMatch.deleteMany({
            where: { id: { in: [...tagTeamMatches.map(m => m.id), ...scheduledMatches.map(m => m.id)] } },
          });
          await prisma.teamBattleMember.deleteMany({
            where: { teamId: { in: teams.map(t => t.id) } },
          });
          await prisma.teamBattle.deleteMany({
            where: { id: { in: teams.map(t => t.id) } },
          });
          await prisma.weaponInventory.deleteMany({
            where: { userId: testUserId },
          });
          await prisma.robot.deleteMany({
            where: { id: { in: robots.map(r => r.id) } },
          });
        }
      ),
      { numRuns: NUM_RUNS }
    );
  });

  it('should include tag team battles in history with battleType indicator', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          numRobots: fc.integer({ min: 4, max: 6 }),
          num1v1Battles: fc.integer({ min: 0, max: 2 }),
          numTagTeamBattles: fc.integer({ min: 0, max: 2 }),
        }),
        async (config) => {
          // Get a weapon from the database
          const weapon = await prisma.weapon.findFirst();
          if (!weapon) {
            throw new Error('No weapons found in database. Run seed first.');
          }

          // Create robots
          const robots = [];
          for (let i = 0; i < config.numRobots; i++) {
            const robot = await prisma.robot.create({
              data: {
                userId: testUserId,
                name: `Test Robot ${Date.now()}_${i}`,
                elo: 1200,
                currentHP: 100,
                maxHP: 100,
                currentShield: 10,
                maxShield: 10,
                yieldThreshold: 20,
              },
            });

            // Create and equip weapon
            const weaponInv = await prisma.weaponInventory.create({
              data: {
                userId: testUserId,
                weaponId: weapon.id,
                pricePaid: 0,
              },
            });

            await prisma.robot.update({
              where: { id: robot.id },
              data: { mainWeaponId: weaponInv.id },
            });

            robots.push(robot);
          }

          // Create 1v1 battles
          const battles1v1 = [];
          for (let i = 0; i < Math.min(config.num1v1Battles, Math.floor(robots.length / 2)); i++) {
            const battle = await prisma.battle.create({
              data: {
                winnerId: robots[i * 2].id,
                leagueType: 'bronze',
                battleType: 'league',
                durationSeconds: 30,
                winnerReward: 1000,
                loserReward: 500,
                ...battleLogFixture({}),
                participants: {
                  create: [
                    { robotId: robots[i * 2].id, team: 1, credits: 1000, eloBefore: 1200, eloAfter: 1216, damageDealt: 100, finalHP: 50, fameAwarded: 10, prestigeAwarded: 5 },
                    { robotId: robots[i * 2 + 1].id, team: 2, credits: 500, eloBefore: 1200, eloAfter: 1184, damageDealt: 50, finalHP: 0, fameAwarded: 5, prestigeAwarded: 0, destroyed: true },
                  ],
                },
              },
            });
            battles1v1.push(battle);
          }

          // Create tag team battles
          const battlesTagTeam = [];
          for (let i = 0; i < Math.min(config.numTagTeamBattles, Math.floor(robots.length / 4)); i++) {
            const battle = await prisma.battle.create({
              data: {
                winnerId: robots[i * 4].id,
                leagueType: 'bronze',
                battleType: 'tag_team',
                durationSeconds: 45,
                winnerReward: 2000,
                loserReward: 1000,
                ...battleLogFixture({}),
                participants: {
                  create: [
                    { robotId: robots[i * 4].id, team: 1, credits: 2000, eloBefore: 1200, eloAfter: 1216, damageDealt: 150, finalHP: 50, fameAwarded: 15, prestigeAwarded: 8 },
                    { robotId: robots[i * 4 + 2].id, team: 2, credits: 1000, eloBefore: 1200, eloAfter: 1184, damageDealt: 75, finalHP: 0, fameAwarded: 8, prestigeAwarded: 0, destroyed: true },
                  ],
                },
              },
            });
            battlesTagTeam.push(battle);
          }

          // Fetch battle history via API
          const response = await request(app)
            .get('/api/matches/history')
            .set('Authorization', `Bearer ${testToken}`);

          expect(response.status).toBe(200);
          expect(response.body.data).toBeDefined();
          expect(Array.isArray(response.body.data)).toBe(true);

          // Verify all 1v1 battles are included
          const battles1v1InResponse = (response.body.data as { battleType: string }[]).filter(
            (b) => b.battleType === 'league'
          );
          expect(battles1v1InResponse.length).toBe(battles1v1.length);

          // Verify all tag team battles are included with tag_team battleType
          const battlesTagTeamInResponse = (response.body.data as { battleType: string }[]).filter(
            (b) => b.battleType === 'tag_team'
          );
          expect(battlesTagTeamInResponse.length).toBe(battlesTagTeam.length);

          // Verify tag team battles have proper battleType indicator
          battlesTagTeamInResponse.forEach((battle) => {
            expect(battle.battleType).toBe('tag_team');
          });

          // Verify total count
          expect(response.body.pagination.total).toBe(battles1v1.length + battlesTagTeam.length);

          // Clean up
          await prisma.battle.deleteMany({
            where: { id: { in: [...battles1v1.map(b => b.id), ...battlesTagTeam.map(b => b.id)] } },
          });
          await prisma.weaponInventory.deleteMany({
            where: { userId: testUserId },
          });
          await prisma.robot.deleteMany({
            where: { id: { in: robots.map(r => r.id) } },
          });
        }
      ),
      { numRuns: NUM_RUNS }
    );
  });
});
