import { Document, Types } from 'mongoose';
import { IPermission } from '../permission/permission.types';

export interface IRole extends Document {
  _id: Types.ObjectId;
  name: string;
  displayName: string;
  description: string;
  permissions: Types.ObjectId[] | IPermission[];
  isSystem: boolean;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface IRolePopulated extends Omit<IRole, 'permissions'> {
  permissions: IPermission[];
}

export enum SystemRole {
  SUPER_ADMIN = 'super_admin',
  ADMIN = 'admin',
  MANAGER = 'manager',
  USER = 'user',
  GUEST = 'guest',
}

export interface CreateRoleDto {
  name: string;
  displayName: string;
  description: string;
  permissions: string[];
}

export interface UpdateRoleDto {
  displayName?: string;
  description?: string;
  permissions?: string[];
  isActive?: boolean;
}