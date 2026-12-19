import type { Request, Response, NextFunction } from 'express';
import { auditService } from './service.js';
import { sendPaginated } from '../../infrastructure/response.js';
import type { AuditQueryInput } from './schemas.js';

export class AuditController {
  async findAll(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.sessionUser) {
        throw new Error('Not authenticated');
      }

      // validateQuery has already parsed and defaulted these
      const query = req.query as unknown as AuditQueryInput;
      const result = await auditService.findAll(req.sessionUser.organizationId, query);

      sendPaginated(res, result.data, query.page, query.pageSize, result.total);
    } catch (error) {
      next(error);
    }
  }
}

export const auditController = new AuditController();
