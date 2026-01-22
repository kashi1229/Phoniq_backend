import { Request, Response, NextFunction } from 'express';
import { roleService } from './role.service';
import { logger } from '../../lib/logger';

export class RoleController {
  async getAll(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const includeInactive = req.query.includeInactive === 'true';
      const roles = await roleService.findAll(includeInactive);
      
      res.json({
        success: true,
        data: roles,
      });
    } catch (error) {
      next(error);
    }
  }

  async getById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const role = await roleService.findById(req.params.id);
      
      if (!role) {
        res.status(404).json({
          success: false,
          message: 'Role not found',
        });
        return;
      }

      res.json({
        success: true,
        data: role,
      });
    } catch (error) {
      next(error);
    }
  }

  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const role = await roleService.create(req.body);
      
      logger.info(`Role created: ${role.name} by user ${req.user?.email}`);
      
      res.status(201).json({
        success: true,
        message: 'Role created successfully',
        data: role,
      });
    } catch (error) {
      next(error);
    }
  }

  async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const role = await roleService.update(req.params.id, req.body);
      
      logger.info(`Role updated: ${role.name} by user ${req.user?.email}`);
      
      res.json({
        success: true,
        message: 'Role updated successfully',
        data: role,
      });
    } catch (error) {
      next(error);
    }
  }

  async delete(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await roleService.delete(req.params.id);
      
      logger.info(`Role deleted: ${req.params.id} by user ${req.user?.email}`);
      
      res.json({
        success: true,
        message: 'Role deleted successfully',
      });
    } catch (error) {
      next(error);
    }
  }
}

export const roleController = new RoleController();