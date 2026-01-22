import { Request } from 'express';
import { AuditLog, IAuditLog } from './audit.model';
import { redis } from '../../config/redis';
import { logger } from '../../lib/logger';

export interface AuditLogDto {
  userId?: string;
  action: string;
  resource: string;
  resourceId?: string;
  details?: Record<string, any>;
  ipAddress: string;
  userAgent: string;
  status: 'success' | 'failure';
  errorMessage?: string;
}

export interface AuditLogQuery {
  userId?: string;
  action?: string;
  resource?: string;
  status?: 'success' | 'failure';
  startDate?: Date;
  endDate?: Date;
  page?: number;
  limit?: number;
}

export class SecurityService {
  private readonly FAILED_ATTEMPTS_PREFIX = 'failed_attempts:';
  private readonly MAX_FAILED_ATTEMPTS = 5;
  private readonly LOCKOUT_DURATION = 30 * 60; // 30 minutes in seconds

  async createAuditLog(data: AuditLogDto): Promise<IAuditLog> {
    const auditLog = await AuditLog.create(data);
    logger.debug(`Audit log created: ${data.action} on ${data.resource}`);
    return auditLog;
  }

  async logFromRequest(
    req: Request,
    action: string,
    resource: string,
    status: 'success' | 'failure',
    details?: Record<string, any>,
    resourceId?: string,
    errorMessage?: string
  ): Promise<void> {
    await this.createAuditLog({
      userId: req.user?._id?.toString(),
      action,
      resource,
      resourceId,
      details,
      ipAddress: this.getClientIp(req),
      userAgent: req.get('user-agent') || 'unknown',
      status,
      errorMessage,
    });
  }

  async getAuditLogs(query: AuditLogQuery): Promise<{
    logs: IAuditLog[];
    total: number;
    pages: number;
  }> {
    const { page = 1, limit = 20 } = query;
    const skip = (page - 1) * limit;

    const filter: any = {};

    if (query.userId) filter.userId = query.userId;
    if (query.action) filter.action = query.action;
    if (query.resource) filter.resource = query.resource;
    if (query.status) filter.status = query.status;

    if (query.startDate || query.endDate) {
      filter.createdAt = {};
      if (query.startDate) filter.createdAt.$gte = query.startDate;
      if (query.endDate) filter.createdAt.$lte = query.endDate;
    }

    const [logs, total] = await Promise.all([
      AuditLog.find(filter)
        .populate('userId', 'email firstName lastName')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      AuditLog.countDocuments(filter),
    ]);

    return {
      logs,
      total,
      pages: Math.ceil(total / limit),
    };
  }

  // Rate limiting for login attempts
  async recordFailedAttempt(identifier: string): Promise<number> {
    const key = `${this.FAILED_ATTEMPTS_PREFIX}${identifier}`;
    const attempts = await redis.incr(key);
    
    if (attempts === 1) {
      await redis.expire(key, this.LOCKOUT_DURATION);
    }
    
    return attempts;
  }

  async getFailedAttempts(identifier: string): Promise<number> {
    const key = `${this.FAILED_ATTEMPTS_PREFIX}${identifier}`;
    const attempts = await redis.get(key);
    return attempts ? parseInt(attempts, 10) : 0;
  }

  async clearFailedAttempts(identifier: string): Promise<void> {
    const key = `${this.FAILED_ATTEMPTS_PREFIX}${identifier}`;
    await redis.del(key);
  }

  async isLockedOut(identifier: string): Promise<boolean> {
    const attempts = await this.getFailedAttempts(identifier);
    return attempts >= this.MAX_FAILED_ATTEMPTS;
  }

  async getLockoutRemainingTime(identifier: string): Promise<number> {
    const key = `${this.FAILED_ATTEMPTS_PREFIX}${identifier}`;
    const ttl = await redis.ttl(key);
    return ttl > 0 ? ttl : 0;
  }

  getClientIp(req: Request): string {
    const forwardedFor = req.headers['x-forwarded-for'];
    if (forwardedFor) {
      const ips = (forwardedFor as string).split(',');
      return ips[0].trim();
    }
    return req.ip || req.socket.remoteAddress || 'unknown';
  }
}

export const securityService = new SecurityService();