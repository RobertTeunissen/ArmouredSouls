import express, { Response } from 'express';
import { z } from 'zod';
import { authenticateToken, AuthRequest } from '../middleware/auth';
import { validateRequest, validated } from '../middleware/schemaValidator';
import { positiveIntParam } from '../utils/securityValidation';
import { getTournamentDetailView } from '../services/tournament/tournamentQueryService';
import { getTournamentOverview } from '../services/tournament/tournamentOverviewService';

const router = express.Router();

// --- Zod schemas for tournament routes ---

const tournamentIdParamsSchema = z.object({
  id: positiveIntParam,
});

/**
 * GET /api/tournaments/overview
 * This season's tournaments from the caller's side: running ones with the
 * caller's entries resolved, completed ones with their champion.
 * Registered before '/:id' so the path is not read as a tournament id.
 */
router.get('/overview', authenticateToken, validateRequest({}), async (req: AuthRequest, res: Response) => {
  res.json(await getTournamentOverview(req.user!.userId));
});

/**
 * GET /api/tournaments/:id
 * Get tournament details with all matches and seedings
 */
router.get('/:id', authenticateToken, ...validated({ params: tournamentIdParamsSchema }, async (_req: AuthRequest, res: Response, { params }) => {
  const { tournament, seedings } = await getTournamentDetailView(params.id);

  res.json({
    success: true,
    tournament,
    seedings,
    timestamp: new Date().toISOString(),
  });
}));

export default router;
