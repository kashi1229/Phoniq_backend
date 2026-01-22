import { Request, Response, NextFunction } from 'express';
import rateLimit, { Options } from 'express-rate-limit';
import { redis } from '../config/redis';
import { TooManyRequestsError } from '../lib/errors';
import { config } from '../config';

interface RateLimitOptions {
  windowMs?: number;
  max?: number;
  message?: string;
  keyGenerator?: (req: Request) => string;
  skipFailedRequests?: boolean;
  skipSuccessfulRequests?: boolean;
}

// Redis store for rate limiting
class RedisStore {
  private prefix: string;

  constructor(prefix: string = 'rl:') {
    this.prefix = prefix;
  }

  async increment(key: string): Promise<{ totalHits: number; resetTime: Date }> {
    const redisKey = `${this.prefix}${key}`;
    const now = Date.now();
    const windowMs = config.security.rateLimitWindowMs;
    const resetTime = new Date(now + windowMs);

    const multi = redis.multi();
    multi.incr(redisKey);
    multi.pttl(redisKey);

    const results = await multi.exec();
    
    if (!results) {
      return { totalHits: 1, resetTime };
    }

    const [[, totalHits], [, ttl]] = results as [[null, number], [null, number]];

    // Set expiry if this is a new key
    if (ttl === -1) {
      await redis.pexpire(redisKey, windowMs);
    }

    return {
      totalHits: totalHits as number,
      resetTime: ttl > 0 ? new Date(now + ttl) : resetTime,
    };
  }

  async decrement(key: string): Promise<void> {
    const redisKey = `${this.prefix}${key}`;
    await redis.decr(redisKey);
  }

  async resetKey(key: string): Promise<void> {
    const redisKey = `${this.prefix}${key}`;
    await redis.del(redisKey);
  }
}

// Default key generator - uses IP address
const defaultKeyGenerator = (req: Request): string => {
  const forwarded = req.headers['x-forwarded-for'];
  if (forwarded) {
    const ips = (forwarded as string).split(',');
    return ips[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
};

// Create rate limiter middleware
export const rateLimiter = (options: RateLimitOptions = {}) => {
  const {
    windowMs = config.security.rateLimitWindowMs,
    max = config.security.rateLimitMaxRequests,
    message = 'Too many requests, please try again later',
    keyGenerator = defaultKeyGenerator,
    skipFailedRequests = false,
    skipSuccessfulRequests = false,
  } = options;

  const store = new RedisStore('rl:');

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const key = keyGenerator(req);
      const { totalHits, resetTime } = await store.increment(key);

      // Set rate limit headers
      res.setHeader('X-RateLimit-Limit', max);
      res.setHeader('X-RateLimit-Remaining', Math.max(0, max - totalHits));
      res.setHeader('X-RateLimit-Reset', resetTime.toISOString());

      if (totalHits > max) {
        res.setHeader('Retry-After', Math.ceil((resetTime.getTime() - Date.now()) / 1000));
        throw new TooManyRequestsError(message);
      }

      // Handle skip options
      if (skipFailedRequests || skipSuccessfulRequests) {
        res.on('finish', async () => {
          const statusCode = res.statusCode;
          const shouldSkip =
            (skipFailedRequests && statusCode >= 400) ||
            (skipSuccessfulRequests && statusCode < 400);

          if (shouldSkip) {
            await store.decrement(key);
          }
        });
      }

      next();
    } catch (error) {
      next(error);
    }
  };
};

// Strict rate limiter for sensitive endpoints
export const strictRateLimiter = rateLimiter({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 5,
  message: 'Too many attempts. Please try again in an hour.',
});

// API rate limiter
export const apiRateLimiter = rateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100,
  message: 'API rate limit exceeded. Please try again later.',
});

// Auth rate limiter for login/register
export const authRateLimiter = rateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10,
  message: 'Too many authentication attempts. Please try again later.',
  skipSuccessfulRequests: true,
});