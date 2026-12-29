import type { Request, Response, NextFunction } from 'express';
import { notificationService } from './service.js';
import { sendSuccess, sendNoContent } from '../../infrastructure/response.js';

export class NotificationController {
  async findRecent(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.sessionUser) {
        throw new Error('Not authenticated');
      }
      const result = await notificationService.findRecent(
        req.sessionUser.organizationId,
        req.sessionUser.user.id,
        Number(req.query.limit)
      );
      sendSuccess(res, result);
    } catch (error) {
      next(error);
    }
  }

  async markRead(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.sessionUser) {
        throw new Error('Not authenticated');
      }
      await notificationService.markRead(
        req.sessionUser.organizationId,
        req.sessionUser.user.id,
        req.params.id as string
      );
      sendNoContent(res);
    } catch (error) {
      next(error);
    }
  }

  async markAllRead(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.sessionUser) {
        throw new Error('Not authenticated');
      }
      await notificationService.markAllRead(req.sessionUser.organizationId, req.sessionUser.user.id);
      sendNoContent(res);
    } catch (error) {
      next(error);
    }
  }
}

export const notificationController = new NotificationController();
