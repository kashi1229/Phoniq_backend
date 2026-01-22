import { IUser } from '../modules/user/user.types';
import { ISession } from '../modules/session/session.types';

declare global {
  namespace Express {
    interface Request {
      user?: IUser;
      session?: ISession;
      requestId?: string;
    }
  }
}

export {};