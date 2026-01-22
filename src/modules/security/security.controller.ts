import { Request, Response, NextFunction } from 'express';
import { securityService } from './security.service';

export class SecurityController {
  async getAuditLogs(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const {
        userId,
        action,
        resource,
        status,
        startDate,
        endDate,
        page,
        limit,
      } = req.query;

      const result = await securityService.getAuditLogs({
        userId: userId as string,
        action: action as string,
        resource: resource as string,
        status: status as 'success' | 'failure',
        startDate: startDate ? new Date(startDate as string) : undefined,
        endDate: endDate ? new Date(endDate as string) : undefined,
        page: page ? parseInt(page as string, 10) : undefined,
        limit: limit ? parseInt(limit as string, 10) : undefined,
      });

      res.json({
        success: true,
        data: result.logs,
        pagination: {
          total: result.total,
          pages: result.pages,
          page: page ? parseInt(page as string, 10) : 1,
          limit: limit ? parseInt(limit as string, 10) : 20,
        },
      });
    } catch (error) {
      next(error);
    }
  }

  async getMyAuditLogs(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { action, resource, status, startDate, endDate, page, limit } = req.query;

      const result = await securityService.getAuditLogs({
        userId: req.user!._id.toString(),
        action: action as string,
        resource: resource as string,
        status: status as 'success' | 'failure',
        startDate: startDate ? new Date(startDate as string) : undefined,
        endDate: endDate ? new Date(endDate as string) : undefined,
        page: page ? parseInt(page as string, 10) : undefined,
        limit: limit ? parseInt(limit as string, 10) : undefined,
      });

      res.json({
        success: true,
        data: result.logs,
        pagination: {
          total: result.total,
          pages: result.pages,
          page: page ? parseInt(page as string, 10) : 1,
          limit: limit ? parseInt(limit as string, 10) : 20,
        },
      });
    } catch (error) {
      next(error);
    }
  }
}

export const securityController = new SecurityController();