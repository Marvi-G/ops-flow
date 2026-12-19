import { Router } from 'express';
import { auditController } from './controller.js';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize, PERMISSIONS } from '../../middleware/authorize.js';
import { validateQuery } from '../../middleware/validation.js';
import { auditQuerySchema } from './schemas.js';

const router = Router();

// All routes require authentication
router.use(authenticate);

// The activity log: read-only. Entries are only ever written by the modules themselves.
router.get(
  '/',
  validateQuery(auditQuerySchema),
  authorize(PERMISSIONS.AUDIT_READ),
  auditController.findAll
);

export default router;
