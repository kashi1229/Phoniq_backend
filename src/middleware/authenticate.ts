import { Request, Response, NextFunction } from 'express';
import { verifyAccessToken } from '../lib/jwt';
import { userService } from '../modules/user/user.service';
import { sessionService } from '../modules/session/session.service';
import { UnauthorizedError } from '../lib/errors';
import { IUserPopulated } from '../modules/user/user.types';

export const authenticate = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedError('Access token is required');
    }

    const token = authHeader.split(' ')[1];
    
    if (!token) {
      throw new UnauthorizedError('Access token is required');
    }

    const decoded = verifyAccessToken(token);

    // Verify session is still valid
    const isSessionValid = await sessionService.isSessionValid(
      decoded.userId,
      decoded.sessionId
    );

    if (!isSessionValid) {
      throw new UnauthorizedError('Session has been invalidated');
    }

    // Get user with populated role
    const user = await userService.findById(decoded.userId);
    
    if (!user) {
      throw new UnauthorizedError('User not found');
    }

    if (!user.isActive) {
      throw new UnauthorizedError('User account has been deactivated');
    }

    // Get session details
    const session = await sessionService.findById(decoded.sessionId);

    // Attach user and session to request
    req.user = user as IUserPopulated;
    req.session = session || undefined;

    // Update session activity (async, don't wait)
    sessionService.updateActivity(decoded.sessionId).catch(() => {});

    next();
  } catch (error) {
    next(error);
  }
};

// Optional authentication - doesn't throw if no token
export const optionalAuthenticate = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return next();
    }

    const token = authHeader.split(' ')[1];
    
    if (!token) {
      return next();
    }

    try {
      const decoded = verifyAccessToken(token);
      const user = await userService.findById(decoded.userId);
      
      if (user && user.isActive) {
        req.user = user as IUserPopulated;
        const session = await sessionService.findById(decoded.sessionId);
        req.session = session || undefined;
      }
    } catch {
      // Ignore token errors for optional auth
    }

    next();
  } catch (error) {
    next(error);
  }
};