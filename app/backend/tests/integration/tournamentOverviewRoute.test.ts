/**
 * `GET /api/tournaments/overview` against the real database: the caller's
 * entries in a running tournament (in with the next opponent, out in round 1,
 * not entered) and a completed tournament's champion, without bracket rows.
 * One listening server for the whole file.
 */
import http from 'node:http';
import express from 'express';
import request from 'supertest';
import prisma from '../../src/lib/prisma';
import tournamentRoutes from '../../src/routes/tournaments';
import { errorHandler } from '../../src/middleware/errorHandler';
import { generateToken } from '../../src/services/auth/jwtService';

const RUN = `tov${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const app = express();
app.use(express.json());
app.use('/api/tournaments', tournamentRoutes);
app.use(errorHandler);

describe('GET /api/tournaments/overview', () => {
  let server: http.Server;
  const userIds: number[] = [];
  const tournamentIds: number[] = [];
  let me: { id: number; username: string };
  const robot: Record<string, number> = {};

  beforeAll(async () => {
    server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    const mine = await prisma.user.create({ data: { username: `${RUN}_me`, passwordHash: 'x', stableName: `${RUN} Mine` } });
    const rival = await prisma.user.create({ data: { username: `${RUN}_rival`, passwordHash: 'x', stableName: `${RUN} Rivals` } });
    me = { id: mine.id, username: mine.username };
    userIds.push(mine.id, rival.id);
    const make = async (key: string, userId: number): Promise<void> => {
      robot[key] = (await prisma.robot.create({
        data: { userId, name: `${RUN}_${key}`, elo: 1200, currentHP: 10, maxHP: 10, currentShield: 2, maxShield: 2 },
      })).id;
    };
    await make('bolt', mine.id);
    await make('spark', mine.id);
    await make('idle', mine.id);
    await make('crusher', rival.id);
    await make('grunt', rival.id);

    const running = await prisma.tournament.create({
      data: { name: `${RUN} Cup`, tournamentType: 'single_elimination', participantType: 'robot', status: 'active', currentRound: 2, maxRounds: 2, totalParticipants: 4 },
    });
    const done = await prisma.tournament.create({
      data: {
        name: `${RUN} Old Cup`, tournamentType: 'single_elimination', participantType: 'robot', status: 'completed',
        currentRound: 1, maxRounds: 1, totalParticipants: 2, winnerId: robot.crusher, completedAt: new Date(),
      },
    });
    tournamentIds.push(running.id, done.id);
    await prisma.scheduledTournamentMatch.createMany({
      data: [
        { tournamentId: running.id, round: 1, matchNumber: 1, participant1Id: robot.bolt, participant2Id: robot.grunt, winnerId: robot.bolt, status: 'completed', completedAt: new Date() },
        { tournamentId: running.id, round: 1, matchNumber: 2, participant1Id: robot.crusher, participant2Id: robot.spark, winnerId: robot.crusher, status: 'completed', completedAt: new Date() },
        { tournamentId: running.id, round: 2, matchNumber: 1, participant1Id: robot.bolt, participant2Id: robot.crusher, status: 'pending' },
      ],
    });
  });

  afterAll(async () => {
    await prisma.scheduledTournamentMatch.deleteMany({ where: { tournamentId: { in: tournamentIds } } });
    await prisma.tournament.deleteMany({ where: { id: { in: tournamentIds } } });
    await prisma.robot.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  });

  it("returns the caller's entries and the champion", async () => {
    const token = generateToken({ id: String(me.id), username: me.username, role: 'user', tokenVersion: 0 });
    const res = await request(server).get('/api/tournaments/overview').set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    const running = res.body.running.find((t: { id: number }) => t.id === tournamentIds[0]);
    expect(running).toMatchObject({ currentRound: 2, maxRounds: 2, totalParticipants: 4 });
    expect(running.entries).toEqual([
      { id: robot.bolt, name: `${RUN}_bolt`, status: 'in', nextOpponent: `${RUN}_crusher`, eliminatedInRound: null },
      { id: robot.spark, name: `${RUN}_spark`, status: 'out', nextOpponent: null, eliminatedInRound: 1 },
    ]);
    expect(running.notEntered).toEqual([{ id: robot.idle, name: `${RUN}_idle` }]);
    expect(running).not.toHaveProperty('matches');

    const completed = res.body.completed.find((t: { id: number }) => t.id === tournamentIds[1]);
    expect(completed.champion).toEqual({ id: robot.crusher, name: `${RUN}_crusher`, stable: { id: userIds[1], name: `${RUN} Rivals` } });
  });

  it('requires a login', async () => {
    expect((await request(server).get('/api/tournaments/overview')).status).toBe(401);
  });
});
