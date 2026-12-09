import express, { Response } from 'express';
import { authenticateToken, AuthRequest } from '../middleware/auth';
import { validateRequest } from '../middleware/schemaValidator';
import { TimedCache } from '../lib/timedCache';
import { getAllWeapons } from '../services/shared';

const router = express.Router();

// Cache weapons for 30 minutes — catalog only changes on deploy/seed
const weaponsCache = new TimedCache<unknown[]>(30 * 60 * 1000);

// Get all available weapons
router.get('/', authenticateToken, validateRequest({}), async (req: AuthRequest, res: Response) => {
    const cached = weaponsCache.get();
    if (cached) {
      res.set('Cache-Control', 'public, max-age=1800');
      res.json(cached);
      return;
    }

    const weapons = await getAllWeapons();

    weaponsCache.set(weapons);
    res.set('Cache-Control', 'public, max-age=1800');
    res.json(weapons);
});

export default router;
