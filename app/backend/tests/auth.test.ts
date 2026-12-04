import request from 'supertest';
import prisma from '../src/lib/prisma';
import bcrypt from 'bcrypt';
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import authRoutes from '../src/routes/auth';
import userRoutes from '../src/routes/user';
import { errorHandler } from '../src/middleware/errorHandler';
import type { User } from '../generated/prisma';

dotenv.config();


// Create test app
const app = express();
app.use(cors());
app.use(express.json());
app.use('/api/auth', authRoutes);
app.use('/api/user', userRoutes);

// Spec #51: without the errorHandler mounted, a thrown AppError falls through
// to Express's default handler, which sends the right status with an EMPTY
// body. That is why these suites saw 400 but no `body.error` or `body.code`.
app.use(errorHandler);

describe('Authentication Endpoints', () => {
  let testUserIds: number[] = [];
  let testUser: User;
  const testPassword = 'testpass123';

  beforeAll(async () => {
    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    // Create a test user for each test
    const testUsername = `testuser_${Date.now()}_${Math.random().toString(36).substring(7)}`;
    const passwordHash = await bcrypt.hash(testPassword, 10);
    testUser = await prisma.user.create({
      data: {
        username: testUsername,
        passwordHash,
        role: 'user',
        currency: 100000,
        prestige: 0,
      },
    });
    testUserIds.push(testUser.id);
  });

  afterEach(async () => {
    // Clean up test users
    if (testUserIds.length > 0) {
      // Get robot IDs for this user
      const robots = await prisma.robot.findMany({
        where: { userId: { in: testUserIds } },
        select: { id: true },
      });
      const robotIds = robots.map(r => r.id);

      if (robotIds.length > 0) {
        await prisma.battleParticipant.deleteMany({
          where: { robotId: { in: robotIds } },
        });
        await prisma.battle.deleteMany({
          where: {
            participants: { some: { robotId: { in: robotIds } } },
          },
        });
        await prisma.scheduledMatchParticipant.deleteMany({
          where: { participantId: { in: robotIds } },
        });
        await prisma.scheduledMatch.deleteMany({
          where: {
            participants: { some: { participantId: { in: robotIds } } },
          },
        });
      }

      await prisma.weaponInventory.deleteMany({
        where: { userId: { in: testUserIds } },
      });
      await prisma.facility.deleteMany({
        where: { userId: { in: testUserIds } },
      });
      await prisma.robot.deleteMany({
        where: { userId: { in: testUserIds } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: testUserIds } },
      });
    }
    
    testUserIds = [];
  });

  describe('POST /api/auth/login', () => {
    it('should successfully login with valid credentials', async () => {
      const response = await request(app)
        .post('/api/auth/login')
        .send({
          username: testUser.username,
          password: testPassword,
        });

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('token');
      expect(response.body).toHaveProperty('user');
      
      // Verify user data structure matches frontend expectations
      const { user } = response.body;
      expect(user).toHaveProperty('id');
      expect(user).toHaveProperty('username');
      expect(user).toHaveProperty('email');
      expect(user).toHaveProperty('role');
      expect(user).toHaveProperty('currency');
      expect(user).toHaveProperty('prestige');
      
      // Verify no stableName field (removed from frontend interface)
      expect(user).not.toHaveProperty('stableName');
      
      // Verify correct values
      expect(user.username).toBe(testUser.username);
      expect(user.role).toBe('user');
      expect(user.currency).toBe(100000);
    });

    it('should return 401 for invalid credentials', async () => {
      const response = await request(app)
        .post('/api/auth/login')
        .send({
          username: testUser.username,
          password: 'wrongpassword',
        });

      expect(response.status).toBe(401);
      expect(response.body).toHaveProperty('error');
    });

    it('should record a failed login as a security signal without the submitted values', async () => {
      const startedAt = new Date();
      await request(app).post('/api/auth/login').send({ username: testUser.username, password: 'wrongpassword' });

      // Written fire-and-forget; give the insert a moment.
      const until = Date.now() + 3000;
      let rows = await prisma.securityEvent.findMany({ where: { signal: 'failed_login', userId: testUser.id } });
      while (rows.length === 0 && Date.now() < until) {
        await new Promise((resolve) => setTimeout(resolve, 50));
        rows = await prisma.securityEvent.findMany({ where: { signal: 'failed_login', userId: testUser.id } });
      }
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ endpoint: '/api/auth/login', details: { reason: 'wrong_password' } });
      expect(rows[0].sourceIp).toBeTruthy();
      expect(JSON.stringify(rows.map(({ id: _id, ...rest }) => rest))).not.toContain('wrongpassword');
      await prisma.securityEvent.deleteMany({ where: { userId: testUser.id, occurredAt: { gte: startedAt } } });
    });

    it('should return 400 for missing credentials', async () => {
      const response = await request(app)
        .post('/api/auth/login')
        .send({
          username: testUser.username,
        });

      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('error');
    });
  });

  describe('GET /api/user/profile', () => {
    let authToken: string;

    beforeEach(async () => {
      // Login to get token
      const loginResponse = await request(app)
        .post('/api/auth/login')
        .send({
          username: testUser.username,
          password: testPassword,
        });
      
      authToken = loginResponse.body.token;
    });

    it('should return user profile with correct data structure', async () => {
      const response = await request(app)
        .get('/api/user/profile')
        .set('Authorization', `Bearer ${authToken}`);

      expect(response.status).toBe(200);
      
      // Verify user data structure
      expect(response.body).toHaveProperty('id');
      expect(response.body).toHaveProperty('username');
      expect(response.body).toHaveProperty('email');
      expect(response.body).toHaveProperty('role');
      expect(response.body).toHaveProperty('currency');
      expect(response.body).toHaveProperty('prestige');
      expect(response.body).toHaveProperty('createdAt');
      
      // stableName may be present in the response - that's okay
      // Just verify no sensitive data is returned
      expect(response.body).not.toHaveProperty('passwordHash');
    });

    it('should return 401 without authentication token', async () => {
      const response = await request(app)
        .get('/api/user/profile');

      expect(response.status).toBe(401);
    });

    it('should return 401 with invalid token', async () => {
      const response = await request(app)
        .get('/api/user/profile')
        .set('Authorization', 'Bearer invalid-token');

      expect(response.status).toBe(401);
    });
  });

  describe('Test User Compatibility', () => {
    it('should verify test user can login and access profile', async () => {
      // This test verifies that test users created by seed.ts
      // have the same structure and can login successfully
      
      // First check if test_user_001 exists (from seed data)
      const seedTestUser = await prisma.user.findUnique({
        where: { username: 'test_user_001' },
      });

      // Only run this test if seed data exists
      if (seedTestUser) {
        // Login with test user
        const loginResponse = await request(app)
          .post('/api/auth/login')
          .send({
            username: 'test_user_001',
            password: 'testpass123',
          });

        expect(loginResponse.status).toBe(200);
        expect(loginResponse.body).toHaveProperty('token');
        
        // Get profile
        const profileResponse = await request(app)
          .get('/api/user/profile')
          .set('Authorization', `Bearer ${loginResponse.body.token}`);

        expect(profileResponse.status).toBe(200);
        expect(profileResponse.body.username).toBe('test_user_001');
        expect(profileResponse.body.role).toBe('user');
        // Currency may have been modified by other tests or game cycles,
        // so just verify it's a number rather than an exact value
        expect(typeof profileResponse.body.currency).toBe('number');
      } else {
        console.log('Skipping test_user_001 test - seed data not present');
      }
    });
  });
});
