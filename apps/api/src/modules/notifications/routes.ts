import { Router } from 'express';
import { notificationController } from './controller.js';
import { authenticate } from '../../middleware/authenticate.js';
import { validateParams, validateQuery } from '../../middleware/validation.js';
import { notificationQuerySchema, notificationParamsSchema } from './schemas.js';

const router = Router();

// All routes require authentication. There is no role permission here: every role,
// viewers included, reads and dismisses its own notifications.
router.use(authenticate);

router.get('/', validateQuery(notificationQuerySchema), notificationController.findRecent);
router.post('/read-all', notificationController.markAllRead);
router.patch('/:id/read', validateParams(notificationParamsSchema), notificationController.markRead);

export default router;
