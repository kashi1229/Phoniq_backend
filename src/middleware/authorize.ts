import { Request, Response, NextFunction } from 'express';
import { ForbiddenError, UnauthorizedError } from '../lib/errors';
import { roleService } from '../modules/role/role.service';
import { SystemRole } from '../modules/role/role.types';
import { IRole } from '../modules/role/role.types';

type PermissionCheck = string | string[];

export const authorize = (requiredPermissions: PermissionCheck) => {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication required');
      }

      const userRole = req.user.role as IRole;
      
      if (!userRole) {
        throw new ForbiddenError('User role not found');
      }

      // Super admin bypasses all permission checks
      if (userRole.name === SystemRole.SUPER_ADMIN) {
        return next();
      }

      const permissions = Array.isArray(requiredPermissions) 
        ? requiredPermissions 
        : [requiredPermissions];

      // Check if user has any of the required permissions
      const hasPermission = await roleService.hasAnyPermission(
        userRole._id.toString(),
        permissions
      );

      if (!hasPermission) {
        throw new ForbiddenError(
          `Access denied. Required permission(s): ${permissions.join(', ')}`
        );
      }

      next();
    } catch (error) {
      next(error);
    }
  };
};

// Authorize specific roles
export const authorizeRoles = (...allowedRoles: string[]) => {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication required');
      }

      const userRole = req.user.role as IRole;
      
      if (!userRole) {
        throw new ForbiddenError('User role not found');
      }

      // Super admin bypasses all role checks
      if (userRole.name === SystemRole.SUPER_ADMIN) {
        return next();
      }

      const normalizedAllowedRoles = allowedRoles.map(r => r.toLowerCase());
      
      if (!normalizedAllowedRoles.includes(userRole.name.toLowerCase())) {
        throw new ForbiddenError(
          `Access denied. Required role(s): ${allowedRoles.join(', ')}`
        );
      }

      next();
    } catch (error) {
      next(error);
    }
  };
};

// Check if user owns the resource or has admin permissions
export const authorizeOwnerOrPermission = (
  permission: string,
  getOwnerId: (req: Request) => string | Promise<string>
) => {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication required');
      }

      const userRole = req.user.role as IRole;

      // Super admin bypasses all checks
      if (userRole.name === SystemRole.SUPER_ADMIN) {
        return next();
      }

      // Check if user owns the resource
      const ownerId = await getOwnerId(req);
      if (ownerId === req.user._id.toString()) {
        return next();
      }

      // Check if user has the permission
      const hasPermission = await roleService.hasPermission(
        userRole._id.toString(),
        permission
      );

      if (!hasPermission) {
        throw new ForbiddenError('Access denied. You can only access your own resources.');
      }

      next();
    } catch (error) {
      next(error);
    }
  };
};

// Require email verification
export const requireEmailVerification = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  if (!req.user) {
    return next(new UnauthorizedError('Authentication required'));
  }

  if (!req.user.isEmailVerified) {
    return next(new ForbiddenError('Email verification required'));
  }

  next();
};

// Require 2FA to be enabled
export const requireTwoFactor = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  if (!req.user) {
    return next(new UnauthorizedError('Authentication required'));
  }

  if (!req.user.twoFactorEnabled) {
    return next(new ForbiddenError('Two-factor authentication must be enabled'));
  }

  next();
};