import { queueEmail } from './queue';
import { config } from '../config';

export const sendVerificationEmail = async (
  email: string,
  name: string,
  token: string
): Promise<void> => {
  const url = `${config.frontendUrl}/verify-email?token=${token}`;
  
  await queueEmail('verification', {
    to: email,
    subject: `Verify your email - ${config.appName}`,
    name,
    url,
  });
};

export const sendPasswordResetEmail = async (
  email: string,
  name: string,
  token: string
): Promise<void> => {
  const url = `${config.frontendUrl}/reset-password?token=${token}`;
  
  await queueEmail('password_reset', {
    to: email,
    subject: `Reset your password - ${config.appName}`,
    name,
    url,
  });
};

export const sendPasswordChangedEmail = async (
  email: string,
  name: string
): Promise<void> => {
  await queueEmail('password_changed', {
    to: email,
    subject: `Password changed - ${config.appName}`,
    name,
  });
};

export const sendLoginAlertEmail = async (
  email: string,
  name: string,
  ip: string,
  userAgent: string
): Promise<void> => {
  await queueEmail('login_alert', {
    to: email,
    subject: `New login to your account - ${config.appName}`,
    name,
    ip,
    userAgent,
    time: new Date().toISOString(),
  });
};