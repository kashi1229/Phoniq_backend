import mongoose, { Schema } from 'mongoose';
import crypto from 'crypto';
import { IToken, TokenType } from './token.types';

const tokenSchema = new Schema<IToken>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    token: {
      type: String,
      required: true,
      unique: true,
    },
    type: {
      type: String,
      required: true,
      enum: Object.values(TokenType),
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    usedAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
  }
);

// Indexes
tokenSchema.index({ userId: 1, type: 1 });
tokenSchema.index({ token: 1 });
tokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 }); // TTL index

// Generate secure token before saving
tokenSchema.pre('save', function(next) {
  if (!this.isNew) {
    return next();
  }
  
  this.token = crypto.randomBytes(32).toString('hex');
  next();
});

export const Token = mongoose.model<IToken>('Token', tokenSchema);