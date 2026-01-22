import { Request, Response, NextFunction } from 'express';
import { userService } from './user.service';
import { logger } from '../../lib/logger';

export class UserController {
  async getAll(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { page, limit, search, role, isActive } = req.query;
      
      const result = await userService.findAll({
        page: page ? parseInt(page as string, 10) : undefined,
        limit: limit ? parseInt(limit as string, 10) : undefined,
        search: search as string,
        role: role as string,
        isActive: isActive === 'true' ? true : isActive === 'false' ? false : undefined,
      });

      res.json({
        success: true,
        data: result.users.map(u => userService.formatUserResponse(u)),
        pagination: {
          total: result.total,
          pages: result.pages,
          page: page ? parseInt(page as string, 10) : 1,
          limit: limit ? parseInt(limit as string, 10) : 10,
        },
      });
    } catch (error) {
      next(error);
    }
  }

  async getById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = await userService.findById(req.params.id);
      
      if (!user) {
        res.status(404).json({
          success: false,
          message: 'User not found',
        });
        return;
      }

      res.json({
        success: true,
        data: userService.formatUserResponse(user),
      });
    } catch (error) {
      next(error);
    }
  }

  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = await userService.create(req.body);
      
      logger.info(`User created: ${user.email} by ${req.user?.email}`);
      
      res.status(201).json({
        success: true,
        message: 'User created successfully',
        data: userService.formatUserResponse(user),
      });
    } catch (error) {
      next(error);
    }
  }

  async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = await userService.update(req.params.id, req.body);
      
      logger.info(`User updated: ${user.email} by ${req.user?.email}`);
      
      res.json({
        success: true,
        message: 'User updated successfully',
        data: userService.formatUserResponse(user),
      });
    } catch (error) {
      next(error);
    }
  }

  async delete(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await userService.delete(req.params.id);
      
      logger.info(`User deleted: ${req.params.id} by ${req.user?.email}`);
      
      res.json({
        success: true,
        message: 'User deleted successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  async getMe(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = await userService.findById(req.user!._id.toString());
      
      if (!user) {
        res.status(404).json({
          success: false,
          message: 'User not found',
        });
        return;
      }

      res.json({
        success: true,
        data: userService.formatUserResponse(user),
      });
    } catch (error) {
      next(error);
    }
  }

  async updateMe(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const allowedFields = ['firstName', 'lastName', 'email'];
      const updateData: any = {};
      
      for (const field of allowedFields) {
        if (req.body[field] !== undefined) {
          updateData[field] = req.body[field];
        }
      }

      const user = await userService.update(req.user!._id.toString(), updateData);
      
      res.json({
        success: true,
        message: 'Profile updated successfully',
        data: userService.formatUserResponse(user),
      });
    } catch (error) {
      next(error);
    }
  }
}

export const userController = new UserController();