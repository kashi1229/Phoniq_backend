import { Document, Types } from 'mongoose';

export interface IToken extends Document {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  token: string;
  type: TokenType;
  expiresAt: Date;
  usedAt?: Date;
  createdAt: Date;
}

export enum TokenType {
  EMAIL_VERIFICATION = 'email_verification',
  PASSWORD_RESET = 'password_reset',
  REFRESH = 'refresh',
}

export interface CreateTokenDto {
  userId: string;
  type: TokenType;
  expiresInMinutes?: number;
}