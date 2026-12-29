import { Router } from 'express';
import type { Request, Response, NextFunction } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize, PERMISSIONS } from '../../middleware/authorize.js';
import { sendSuccess } from '../../infrastructure/response.js';
import { dashboardRepository } from './repository.js';

const router = Router();

router.use(authenticate);

// One endpoint for the numbers at the top of the dashboard
router.get(
  '/stats',
  authorize(PERMISSIONS.INCIDENTS_READ),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!req.sessionUser) {
        throw new Error('Not authenticated');
      }
      sendSuccess(res, await dashboardRepository.getStats(req.sessionUser.organizationId));
    } catch (error) {
      next(error);
    }
  }
);

export default router;
