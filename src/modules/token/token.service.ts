import crypto from 'crypto';
import { Token } from './token.model';
import { IToken, TokenType, CreateTokenDto } from './token.types';
import { redis } from '../../config/redis';

export class TokenService {
  private readonly TOKEN_PREFIX = 'token:';

  async create(data: CreateTokenDto): Promise<IToken> {
    // Invalidate any existing tokens of the same type for this user
    await Token.deleteMany({
      userId: data.userId,
      type: data.type,
    });

    const expiresInMinutes = data.expiresInMinutes || this.getDefaultExpiry(data.type);
    const expiresAt = new Date(Date.now() + expiresInMinutes * 60 * 1000);

    const token = await Token.create({
      userId: data.userId,
      type: data.type,
      expiresAt,
    });

    return token;
  }

  async verify(token: string, type: TokenType): Promise<IToken | null> {
    const tokenDoc = await Token.findOne({
      token,
      type,
      expiresAt: { $gt: new Date() },
      usedAt: { $exists: false },
    });

    return tokenDoc;
  }

  async markAsUsed(tokenId: string): Promise<void> {
    await Token.findByIdAndUpdate(tokenId, { usedAt: new Date() });
  }

  async invalidate(token: string): Promise<void> {
    await Token.deleteOne({ token });
  }

  async invalidateAllForUser(userId: string, type?: TokenType): Promise<void> {
    const query: any = { userId };
    if (type) {
      query.type = type;
    }
    await Token.deleteMany(query);
  }

  // Redis-based token blacklist for JWT refresh tokens
  async blacklistToken(token: string, expiresInSeconds: number): Promise<void> {
    await redis.setex(`${this.TOKEN_PREFIX}blacklist:${token}`, expiresInSeconds, '1');
  }

  async isTokenBlacklisted(token: string): Promise<boolean> {
    const result = await redis.get(`${this.TOKEN_PREFIX}blacklist:${token}`);
    return result === '1';
  }

  private getDefaultExpiry(type: TokenType): number {
    switch (type) {
      case TokenType.EMAIL_VERIFICATION:
        return 24 * 60; // 24 hours
      case TokenType.PASSWORD_RESET:
        return 60; // 1 hour
      case TokenType.REFRESH:
        return 7 * 24 * 60; // 7 days
      default:
        return 60;
    }
  }
}

export const tokenService = new TokenService();