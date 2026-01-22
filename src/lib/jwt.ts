import jwt, { JwtPayload, SignOptions } from 'jsonwebtoken';
import { config } from '../config';
import { UnauthorizedError } from './errors';

export interface TokenPayload {
  userId: string;
  email: string;
  role: string;
  sessionId: string;
  type: 'access' | 'refresh';
}

export interface DecodedToken extends JwtPayload, TokenPayload {}

const parseExpiry = (expiry: string): number => {
  const match = expiry.match(/^(\d+)([smhd])$/);
  if (!match) return 900; // Default 15 minutes
  
  const value = parseInt(match[1], 10);
  const unit = match[2];
  
  switch (unit) {
    case 's': return value;
    case 'm': return value * 60;
    case 'h': return value * 60 * 60;
    case 'd': return value * 60 * 60 * 24;
    default: return 900;
  }
};

export const generateAccessToken = (payload: Omit<TokenPayload, 'type'>): string => {
  const options: SignOptions = {
    expiresIn: config.jwt.accessExpiry,
    issuer: config.appName,
    audience: config.appUrl,
  };
  
  return jwt.sign(
    { ...payload, type: 'access' },
    config.jwt.accessSecret,
    options
  );
};

export const generateRefreshToken = (payload: Omit<TokenPayload, 'type'>): string => {
  const options: SignOptions = {
    expiresIn: config.jwt.refreshExpiry,
    issuer: config.appName,
    audience: config.appUrl,
  };
  
  return jwt.sign(
    { ...payload, type: 'refresh' },
    config.jwt.refreshSecret,
    options
  );
};

export const verifyAccessToken = (token: string): DecodedToken => {
  try {
    const decoded = jwt.verify(token, config.jwt.accessSecret, {
      issuer: config.appName,
      audience: config.appUrl,
    }) as DecodedToken;
    
    if (decoded.type !== 'access') {
      throw new UnauthorizedError('Invalid token type');
    }
    
    return decoded;
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      throw new UnauthorizedError('Token has expired', 'TOKEN_EXPIRED');
    }
    if (error instanceof jwt.JsonWebTokenError) {
      throw new UnauthorizedError('Invalid token', 'INVALID_TOKEN');
    }
    throw error;
  }
};

export const verifyRefreshToken = (token: string): DecodedToken => {
  try {
    const decoded = jwt.verify(token, config.jwt.refreshSecret, {
      issuer: config.appName,
      audience: config.appUrl,
    }) as DecodedToken;
    
    if (decoded.type !== 'refresh') {
      throw new UnauthorizedError('Invalid token type');
    }
    
    return decoded;
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      throw new UnauthorizedError('Refresh token has expired', 'REFRESH_TOKEN_EXPIRED');
    }
    if (error instanceof jwt.JsonWebTokenError) {
      throw new UnauthorizedError('Invalid refresh token', 'INVALID_REFRESH_TOKEN');
    }
    throw error;
  }
};

export const decodeToken = (token: string): DecodedToken | null => {
  try {
    return jwt.decode(token) as DecodedToken;
  } catch {
    return null;
  }
};

export const getAccessTokenExpiry = (): number => {
  return parseExpiry(config.jwt.accessExpiry);
};

export const getRefreshTokenExpiry = (): number => {
  return parseExpiry(config.jwt.refreshExpiry);
};