import { Session } from './session.model';
import { ISession, CreateSessionDto, SessionInfo } from './session.types';
import { redis } from '../../config/redis';
import { NotFoundError } from '../../lib/errors';

export class SessionService {
  private readonly SESSION_PREFIX = 'session:';
  private readonly MAX_SESSIONS_PER_USER = 5;

  async create(data: CreateSessionDto): Promise<ISession> {
    // Check and limit active sessions
    const activeSessions = await Session.find({
      userId: data.userId,
      isValid: true,
      expiresAt: { $gt: new Date() },
    }).sort({ createdAt: 1 });

    // Remove oldest sessions if limit exceeded
    if (activeSessions.length >= this.MAX_SESSIONS_PER_USER) {
      const sessionsToRemove = activeSessions.slice(0, activeSessions.length - this.MAX_SESSIONS_PER_USER + 1);
      await Session.deleteMany({
        _id: { $in: sessionsToRemove.map(s => s._id) },
      });
    }

    const session = await Session.create({
      userId: data.userId,
      refreshToken: data.refreshToken,
      userAgent: data.userAgent,
      ipAddress: data.ipAddress,
      expiresAt: data.expiresAt,
    });

    // Cache session in Redis for faster lookup
    await this.cacheSession(session);

    return session;
  }

  async findById(id: string): Promise<ISession | null> {
    return Session.findById(id);
  }

  async findByRefreshToken(refreshToken: string): Promise<ISession | null> {
    return Session.findOne({
      refreshToken,
      isValid: true,
      expiresAt: { $gt: new Date() },
    });
  }

  async findAllByUser(userId: string): Promise<ISession[]> {
    return Session.find({
      userId,
      isValid: true,
      expiresAt: { $gt: new Date() },
    }).sort({ lastActivity: -1 });
  }

  async getUserSessions(userId: string, currentSessionId?: string): Promise<SessionInfo[]> {
    const sessions = await this.findAllByUser(userId);
    
    return sessions.map(session => ({
      id: session._id.toString(),
      userAgent: session.userAgent,
      ipAddress: session.ipAddress,
      lastActivity: session.lastActivity,
      createdAt: session.createdAt,
      isCurrent: session._id.toString() === currentSessionId,
    }));
  }

  async updateActivity(sessionId: string): Promise<void> {
    await Session.findByIdAndUpdate(sessionId, {
      lastActivity: new Date(),
    });
  }

  async invalidate(sessionId: string): Promise<void> {
    const session = await Session.findById(sessionId);
    if (!session) {
      throw new NotFoundError('Session not found');
    }

    await Session.findByIdAndUpdate(sessionId, { isValid: false });
    await this.removeCachedSession(session.userId.toString(), sessionId);
  }

  async invalidateAllForUser(userId: string, exceptSessionId?: string): Promise<number> {
    const query: any = { userId, isValid: true };
    if (exceptSessionId) {
      query._id = { $ne: exceptSessionId };
    }

    const result = await Session.updateMany(query, { isValid: false });
    await this.removeAllCachedSessions(userId);

    return result.modifiedCount;
  }

  async invalidateByRefreshToken(refreshToken: string): Promise<void> {
    const session = await Session.findOne({ refreshToken });
    if (session) {
      await this.invalidate(session._id.toString());
    }
  }

  private async cacheSession(session: ISession): Promise<void> {
    const key = `${this.SESSION_PREFIX}${session.userId}:${session._id}`;
    const ttl = Math.floor((session.expiresAt.getTime() - Date.now()) / 1000);
    
    if (ttl > 0) {
      await redis.setex(key, ttl, JSON.stringify({
        id: session._id.toString(),
        userId: session.userId.toString(),
        isValid: session.isValid,
      }));
    }
  }

  private async removeCachedSession(userId: string, sessionId: string): Promise<void> {
    const key = `${this.SESSION_PREFIX}${userId}:${sessionId}`;
    await redis.del(key);
  }

  private async removeAllCachedSessions(userId: string): Promise<void> {
    const pattern = `${this.SESSION_PREFIX}${userId}:*`;
    const keys = await redis.keys(pattern);
    if (keys.length > 0) {
      await redis.del(...keys);
    }
  }

  async isSessionValid(userId: string, sessionId: string): Promise<boolean> {
    // Check cache first
    const key = `${this.SESSION_PREFIX}${userId}:${sessionId}`;
    const cached = await redis.get(key);
    
    if (cached) {
      const data = JSON.parse(cached);
      return data.isValid;
    }

    // Fallback to database
    const session = await Session.findOne({
      _id: sessionId,
      userId,
      isValid: true,
      expiresAt: { $gt: new Date() },
    });

    return !!session;
  }
}

export const sessionService = new SessionService();