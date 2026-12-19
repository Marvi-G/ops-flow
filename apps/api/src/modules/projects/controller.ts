import type { Request, Response, NextFunction } from 'express';
import { projectService } from './service.js';
import { sendSuccess, sendCreated, sendNoContent } from '../../infrastructure/response.js';

export class ProjectController {
  async findAll(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.sessionUser) {
        throw new Error('Not authenticated');
      }
      const projects = await projectService.findAll(req.sessionUser.organizationId);
      sendSuccess(res, projects);
    } catch (error) {
      next(error);
    }
  }

  async findById(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.sessionUser) {
        throw new Error('Not authenticated');
      }
      const project = await projectService.findById(
        req.sessionUser.organizationId,
        req.params.id as string
      );
      sendSuccess(res, project);
    } catch (error) {
      next(error);
    }
  }

  async create(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.sessionUser) {
        throw new Error('Not authenticated');
      }
      const project = await projectService.create(
        req.sessionUser.organizationId,
        req.body,
        req.sessionUser.user.id
      );
      sendCreated(res, project);
    } catch (error) {
      next(error);
    }
  }

  async update(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.sessionUser) {
        throw new Error('Not authenticated');
      }
      const project = await projectService.update(
        req.sessionUser.organizationId,
        req.params.id as string,
        req.body,
        req.sessionUser.user.id
      );
      sendSuccess(res, project);
    } catch (error) {
      next(error);
    }
  }

  async delete(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.sessionUser) {
        throw new Error('Not authenticated');
      }
      await projectService.delete(req.sessionUser.organizationId, req.params.id as string, req.sessionUser.user.id);
      sendNoContent(res);
    } catch (error) {
      next(error);
    }
  }
}

export const projectController = new ProjectController();
