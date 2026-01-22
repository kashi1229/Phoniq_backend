import speakeasy from 'speakeasy';
import QRCode from 'qrcode';
import { config } from '../config';

export interface TwoFactorSecret {
  secret: string;
  otpauthUrl: string;
  qrCode: string;
}

export const generateTwoFactorSecret = async (
  email: string
): Promise<TwoFactorSecret> => {
  const secret = speakeasy.generateSecret({
    name: `${config.appName}:${email}`,
    issuer: config.appName,
    length: 32,
  });

  const qrCode = await QRCode.toDataURL(secret.otpauth_url!);

  return {
    secret: secret.base32,
    otpauthUrl: secret.otpauth_url!,
    qrCode,
  };
};

export const verifyTwoFactorToken = (
  token: string,
  secret: string
): boolean => {
  return speakeasy.totp.verify({
    secret,
    encoding: 'base32',
    token,
    window: 1, // Allow 1 step before/after for clock drift
  });
};

export const generateBackupCodes = (count: number = 10): string[] => {
  const codes: string[] = [];
  
  for (let i = 0; i < count; i++) {
    const code = Math.random().toString(36).substring(2, 8).toUpperCase() +
                 Math.random().toString(36).substring(2, 8).toUpperCase();
    codes.push(code);
  }
  
  return codes;
};