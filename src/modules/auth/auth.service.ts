import { Request } from 'express';
import { userService } from '../user/user.service';
import { tokenService } from '../token/token.service';
import { sessionService } from '../session/session.service';
import { securityService } from '../security/security.service';
import { TokenType } from '../token/token.types';
import { IUser, IUserPopulated } from '../user/user.types';
import {
  RegisterDto,
  LoginDto,
  AuthResponse,
  TokenResponse,
  TwoFactorSetupResponse,
  ChangePasswordDto,
} from './auth.types';
import {
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
  getAccessTokenExpiry,
  getRefreshTokenExpiry,
} from '../../lib/jwt';
import { comparePassword, hashPassword } from '../../lib/password';
import { generateTwoFactorSecret, verifyTwoFactorToken, generateBackupCodes } from '../../lib/twoFactor';
import { sendEmail, emailTemplates } from '../../lib/email';
import { config } from '../../config';
import {
  UnauthorizedError,
  BadRequestError,
  NotFoundError,
  TooManyRequestsError,
} from '../../lib/errors';
import { logger } from '../../lib/logger';

export class AuthService {
  async register(data: RegisterDto, req: Request): Promise<AuthResponse> {
    const user = await userService.create(data);

    // Generate email verification token
    const verificationToken = await tokenService.create({
      userId: user._id.toString(),
      type: TokenType.EMAIL_VERIFICATION,
    });

    // Send verification email
    const verificationUrl = `${config.frontendUrl}/verify-email?token=${verificationToken.token}`;
    await sendEmail({
      to: user.email,
      subject: `Verify your email - ${config.appName}`,
      html: emailTemplates.verifyEmail(user.firstName, verificationUrl),
    });

    // Create session and tokens
    const tokens = await this.createSession(user, req);

    // Log audit
    await securityService.logFromRequest(
      req,
      'register',
      'auth',
      'success',
      { email: user.email }
    );

    logger.info(`New user registered: ${user.email}`);

    return this.formatAuthResponse(user, tokens);
  }

  async login(data: LoginDto, req: Request): Promise<AuthResponse | { requiresTwoFactor: true }> {
    const ipAddress = securityService.getClientIp(req);

    // Check for lockout
    if (await securityService.isLockedOut(ipAddress)) {
      const remainingTime = await securityService.getLockoutRemainingTime(ipAddress);
      throw new TooManyRequestsError(
        `Too many failed attempts. Try again in ${Math.ceil(remainingTime / 60)} minutes`
      );
    }

    // Find user with password
    const user = await userService.findByEmailWithSecrets(data.email);
    
    if (!user) {
      await securityService.recordFailedAttempt(ipAddress);
      await securityService.logFromRequest(req, 'login', 'auth', 'failure', { email: data.email }, undefined, 'Invalid credentials');
      throw new UnauthorizedError('Invalid email or password');
    }

    // Check if account is active
    if (!user.isActive) {
      await securityService.logFromRequest(req, 'login', 'auth', 'failure', { email: data.email }, undefined, 'Account inactive');
      throw new UnauthorizedError('Your account has been deactivated');
    }

    // Check if account is locked
    if (user.isLocked) {
      throw new TooManyRequestsError('Account is temporarily locked. Try again later.');
    }

    // Verify password
    const isPasswordValid = await comparePassword(data.password, user.password);
    
    if (!isPasswordValid) {
      await user.incLoginAttempts();
      await securityService.recordFailedAttempt(ipAddress);
      await securityService.logFromRequest(req, 'login', 'auth', 'failure', { email: data.email }, undefined, 'Invalid password');
      throw new UnauthorizedError('Invalid email or password');
    }

    // Check 2FA
    if (user.twoFactorEnabled) {
      if (!data.twoFactorToken) {
        return { requiresTwoFactor: true };
      }

      const isValidToken = verifyTwoFactorToken(data.twoFactorToken, user.twoFactorSecret!);
      
      if (!isValidToken) {
        // Try backup codes
        const isBackupCode = await userService.useBackupCode(user._id.toString(), data.twoFactorToken);
        
        if (!isBackupCode) {
          await securityService.logFromRequest(req, 'login', 'auth', 'failure', { email: data.email }, undefined, 'Invalid 2FA token');
          throw new UnauthorizedError('Invalid two-factor authentication code');
        }
      }
    }

    // Reset failed attempts
    await user.resetLoginAttempts();
    await securityService.clearFailedAttempts(ipAddress);

    // Create session and tokens
    const populatedUser = await userService.findById(user._id.toString()) as IUserPopulated;
    const tokens = await this.createSession(populatedUser, req);

    // Log audit
    await securityService.logFromRequest(req, 'login', 'auth', 'success', { email: user.email });

    // Send login alert email (async, don't wait)
    this.sendLoginAlertEmail(user, req).catch(err => logger.error('Failed to send login alert:', err));

    logger.info(`User logged in: ${user.email}`);

    return this.formatAuthResponse(populatedUser, tokens);
  }

  async logout(refreshToken: string, req: Request): Promise<void> {
    await sessionService.invalidateByRefreshToken(refreshToken);
    await tokenService.blacklistToken(refreshToken, getRefreshTokenExpiry());

    await securityService.logFromRequest(req, 'logout', 'auth', 'success');
    logger.info(`User logged out: ${req.user?.email}`);
  }

  async logoutAll(userId: string, currentSessionId: string, req: Request): Promise<number> {
    const count = await sessionService.invalidateAllForUser(userId, currentSessionId);
    
    await securityService.logFromRequest(req, 'logout_all', 'auth', 'success', { sessionsRevoked: count });
    logger.info(`All sessions revoked for user: ${req.user?.email}`);
    
    return count;
  }

  async refreshTokens(refreshToken: string, req: Request): Promise<TokenResponse> {
    // Check if token is blacklisted
    if (await tokenService.isTokenBlacklisted(refreshToken)) {
      throw new UnauthorizedError('Token has been revoked');
    }

    // Verify token
    const decoded = verifyRefreshToken(refreshToken);

    // Find session
    const session = await sessionService.findByRefreshToken(refreshToken);
    if (!session) {
      throw new UnauthorizedError('Invalid session');
    }

    // Verify session is valid
    if (!await sessionService.isSessionValid(decoded.userId, session._id.toString())) {
      throw new UnauthorizedError('Session has been invalidated');
    }

    // Get user
    const user = await userService.findById(decoded.userId);
    if (!user || !user.isActive) {
      throw new UnauthorizedError('User not found or inactive');
    }

    // Generate new tokens
    const newAccessToken = generateAccessToken({
      userId: user._id.toString(),
      email: user.email,
      role: (user.role as any).name,
      sessionId: session._id.toString(),
    });

    const newRefreshToken = generateRefreshToken({
      userId: user._id.toString(),
      email: user.email,
      role: (user.role as any).name,
      sessionId: session._id.toString(),
    });

    // Update session with new refresh token
    await sessionService.invalidate(session._id.toString());
    await sessionService.create({
      userId: user._id.toString(),
      refreshToken: newRefreshToken,
      userAgent: req.get('user-agent') || 'unknown',
      ipAddress: securityService.getClientIp(req),
      expiresAt: new Date(Date.now() + getRefreshTokenExpiry() * 1000),
    });

    // Blacklist old refresh token
    await tokenService.blacklistToken(refreshToken, getRefreshTokenExpiry());

    await sessionService.updateActivity(session._id.toString());

    return {
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
      expiresIn: getAccessTokenExpiry(),
    };
  }

  async verifyEmail(token: string, req: Request): Promise<void> {
    const tokenDoc = await tokenService.verify(token, TokenType.EMAIL_VERIFICATION);
    
    if (!tokenDoc) {
      throw new BadRequestError('Invalid or expired verification token');
    }

    await userService.verifyEmail(tokenDoc.userId.toString());
    await tokenService.markAsUsed(tokenDoc._id.toString());

    await securityService.logFromRequest(req, 'verify_email', 'auth', 'success');
    logger.info(`Email verified for user: ${tokenDoc.userId}`);
  }

  async resendVerificationEmail(userId: string, req: Request): Promise<void> {
    const user = await userService.findById(userId);
    
    if (!user) {
      throw new NotFoundError('User not found');
    }

    if (user.isEmailVerified) {
      throw new BadRequestError('Email is already verified');
    }

    const verificationToken = await tokenService.create({
      userId: user._id.toString(),
      type: TokenType.EMAIL_VERIFICATION,
    });

    const verificationUrl = `${config.frontendUrl}/verify-email?token=${verificationToken.token}`;
    await sendEmail({
      to: user.email,
      subject: `Verify your email - ${config.appName}`,
      html: emailTemplates.verifyEmail(user.firstName, verificationUrl),
    });

    await securityService.logFromRequest(req, 'resend_verification', 'auth', 'success');
  }

  async forgotPassword(email: string, req: Request): Promise<void> {
    const user = await userService.findByEmail(email);

    // Always return success to prevent email enumeration
    if (!user) {
      logger.debug(`Password reset requested for non-existent email: ${email}`);
      return;
    }

    const resetToken = await tokenService.create({
      userId: user._id.toString(),
      type: TokenType.PASSWORD_RESET,
      expiresInMinutes: 60, // 1 hour
    });

    const resetUrl = `${config.frontendUrl}/reset-password?token=${resetToken.token}`;
    await sendEmail({
      to: user.email,
      subject: `Reset your password - ${config.appName}`,
      html: emailTemplates.resetPassword(user.firstName, resetUrl),
    });

    await securityService.logFromRequest(req, 'forgot_password', 'auth', 'success', { email });
    logger.info(`Password reset email sent to: ${email}`);
  }

  async resetPassword(token: string, newPassword: string, req: Request): Promise<void> {
    const tokenDoc = await tokenService.verify(token, TokenType.PASSWORD_RESET);
    
    if (!tokenDoc) {
      throw new BadRequestError('Invalid or expired reset token');
    }

    const user = await userService.findById(tokenDoc.userId.toString());
    if (!user) {
      throw new NotFoundError('User not found');
    }

    await userService.updatePassword(user._id.toString(), newPassword);
    await tokenService.markAsUsed(tokenDoc._id.toString());

    // Invalidate all sessions
    await sessionService.invalidateAllForUser(user._id.toString());

    // Send confirmation email
    await sendEmail({
      to: user.email,
      subject: `Password changed - ${config.appName}`,
      html: emailTemplates.passwordChanged(user.firstName),
    });

    await securityService.logFromRequest(req, 'reset_password', 'auth', 'success');
    logger.info(`Password reset completed for user: ${user.email}`);
  }

  async changePassword(userId: string, data: ChangePasswordDto, req: Request): Promise<void> {
    const user = await userService.findByEmailWithSecrets(req.user!.email);
    
    if (!user) {
      throw new NotFoundError('User not found');
    }

    const isPasswordValid = await comparePassword(data.currentPassword, user.password);
    if (!isPasswordValid) {
      await securityService.logFromRequest(req, 'change_password', 'auth', 'failure', undefined, undefined, 'Invalid current password');
      throw new BadRequestError('Current password is incorrect');
    }

    await userService.updatePassword(userId, data.newPassword);

    // Invalidate all other sessions
    const sessionId = req.session?._id?.toString();
    if (sessionId) {
      await sessionService.invalidateAllForUser(userId, sessionId);
    }

    // Send confirmation email
    await sendEmail({
      to: user.email,
      subject: `Password changed - ${config.appName}`,
      html: emailTemplates.passwordChanged(user.firstName),
    });

    await securityService.logFromRequest(req, 'change_password', 'auth', 'success');
    logger.info(`Password changed for user: ${user.email}`);
  }

  async setupTwoFactor(userId: string, req: Request): Promise<TwoFactorSetupResponse> {
    const user = await userService.findById(userId);
    
    if (!user) {
      throw new NotFoundError('User not found');
    }

    if (user.twoFactorEnabled) {
      throw new BadRequestError('Two-factor authentication is already enabled');
    }

    const { secret, qrCode } = await generateTwoFactorSecret(user.email);
    const backupCodes = generateBackupCodes();

    // Store temporarily in Redis (15 minutes)
    const { redis } = await import('../../config/redis');
    await redis.setex(
      `2fa_setup:${userId}`,
      900,
      JSON.stringify({ secret, backupCodes })
    );

    await securityService.logFromRequest(req, 'setup_2fa_initiated', 'auth', 'success');

    return {
      secret,
      qrCode,
      backupCodes,
    };
  }

  async enableTwoFactor(userId: string, token: string, req: Request): Promise<void> {
    const { redis } = await import('../../config/redis');
    const setupData = await redis.get(`2fa_setup:${userId}`);
    
    if (!setupData) {
      throw new BadRequestError('Two-factor setup has expired. Please start again.');
    }

    const { secret, backupCodes } = JSON.parse(setupData);

    const isValid = verifyTwoFactorToken(token, secret);
    if (!isValid) {
      throw new BadRequestError('Invalid verification code');
    }

    // Hash backup codes before storing
    const hashedBackupCodes = await Promise.all(
      backupCodes.map((code: string) => hashPassword(code))
    );

    await userService.enableTwoFactor(userId, secret, hashedBackupCodes);
    await redis.del(`2fa_setup:${userId}`);

    await securityService.logFromRequest(req, 'enable_2fa', 'auth', 'success');
    logger.info(`2FA enabled for user: ${req.user?.email}`);
  }

  async disableTwoFactor(userId: string, password: string, req: Request): Promise<void> {
    const user = await userService.findByEmailWithSecrets(req.user!.email);
    
    if (!user) {
      throw new NotFoundError('User not found');
    }

    const isPasswordValid = await comparePassword(password, user.password);
    if (!isPasswordValid) {
      await securityService.logFromRequest(req, 'disable_2fa', 'auth', 'failure', undefined, undefined, 'Invalid password');
      throw new BadRequestError('Invalid password');
    }

    await userService.disableTwoFactor(userId);

    await securityService.logFromRequest(req, 'disable_2fa', 'auth', 'success');
    logger.info(`2FA disabled for user: ${req.user?.email}`);
  }

  async getSessions(userId: string, currentSessionId: string): Promise<any[]> {
    return sessionService.getUserSessions(userId, currentSessionId);
  }

  async revokeSession(userId: string, sessionId: string, req: Request): Promise<void> {
    const session = await sessionService.findById(sessionId);
    
    if (!session || session.userId.toString() !== userId) {
      throw new NotFoundError('Session not found');
    }

    await sessionService.invalidate(sessionId);

    await securityService.logFromRequest(req, 'revoke_session', 'auth', 'success', { sessionId });
    logger.info(`Session revoked: ${sessionId} for user: ${req.user?.email}`);
  }

  private async createSession(user: IUserPopulated, req: Request): Promise<TokenResponse> {
    const sessionId = new (await import('mongoose')).Types.ObjectId().toString();
    
    const accessToken = generateAccessToken({
      userId: user._id.toString(),
      email: user.email,
      role: (user.role as any).name,
      sessionId,
    });

    const refreshToken = generateRefreshToken({
      userId: user._id.toString(),
      email: user.email,
      role: (user.role as any).name,
      sessionId,
    });

    await sessionService.create({
      userId: user._id.toString(),
      refreshToken,
      userAgent: req.get('user-agent') || 'unknown',
      ipAddress: securityService.getClientIp(req),
      expiresAt: new Date(Date.now() + getRefreshTokenExpiry() * 1000),
    });

    return {
      accessToken,
      refreshToken,
      expiresIn: getAccessTokenExpiry(),
    };
  }

  private formatAuthResponse(user: IUserPopulated, tokens: TokenResponse): AuthResponse {
    const role = user.role as any;
    return {
      user: {
        id: user._id.toString(),
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        fullName: `${user.firstName} ${user.lastName}`,
        role: {
          id: role._id?.toString() || role.id,
          name: role.name,
          displayName: role.displayName,
        },
        isEmailVerified: user.isEmailVerified,
        twoFactorEnabled: user.twoFactorEnabled,
      },
      tokens,
    };
  }

  private async sendLoginAlertEmail(user: IUser, req: Request): Promise<void> {
    const ip = securityService.getClientIp(req);
    const userAgent = req.get('user-agent') || 'unknown';
    const time = new Date().toISOString();

    await sendEmail({
      to: user.email,
      subject: `New login to your account - ${config.appName}`,
      html: emailTemplates.loginAlert(user.firstName, ip, userAgent, time),
    });
  }
}

export const authService = new AuthService();