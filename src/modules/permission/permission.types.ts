import { Document } from 'mongoose';

export interface IPermission extends Document {
  _id: string;
  name: string;
  description: string;
  resource: string;
  action: PermissionAction;
  createdAt: Date;
  updatedAt: Date;
}

export type PermissionAction = 'create' | 'read' | 'update' | 'delete' | 'manage';

export const RESOURCES = [
  'users',
  'roles',
  'permissions',
  'settings',
  'audit_logs',
  'sessions',
  'dashboard',
  'reports',
  'analytics',
] as const;

export type Resource = typeof RESOURCES[number];

export const DEFAULT_PERMISSIONS: Array<{ name: string; description: string; resource: string; action: PermissionAction }> = [
  // User permissions
  { name: 'users:create', description: 'Create new users', resource: 'users', action: 'create' },
  { name: 'users:read', description: 'View users', resource: 'users', action: 'read' },
  { name: 'users:update', description: 'Update users', resource: 'users', action: 'update' },
  { name: 'users:delete', description: 'Delete users', resource: 'users', action: 'delete' },
  { name: 'users:manage', description: 'Full user management', resource: 'users', action: 'manage' },
  
  // Role permissions
  { name: 'roles:create', description: 'Create new roles', resource: 'roles', action: 'create' },
  { name: 'roles:read', description: 'View roles', resource: 'roles', action: 'read' },
  { name: 'roles:update', description: 'Update roles', resource: 'roles', action: 'update' },
  { name: 'roles:delete', description: 'Delete roles', resource: 'roles', action: 'delete' },
  { name: 'roles:manage', description: 'Full role management', resource: 'roles', action: 'manage' },
  
  // Settings permissions
  { name: 'settings:read', description: 'View settings', resource: 'settings', action: 'read' },
  { name: 'settings:update', description: 'Update settings', resource: 'settings', action: 'update' },
  { name: 'settings:manage', description: 'Full settings management', resource: 'settings', action: 'manage' },
  
  // Audit log permissions
  { name: 'audit_logs:read', description: 'View audit logs', resource: 'audit_logs', action: 'read' },
  { name: 'audit_logs:manage', description: 'Manage audit logs', resource: 'audit_logs', action: 'manage' },
  
  // Session permissions
  { name: 'sessions:read', description: 'View sessions', resource: 'sessions', action: 'read' },
  { name: 'sessions:delete', description: 'Revoke sessions', resource: 'sessions', action: 'delete' },
  { name: 'sessions:manage', description: 'Manage all sessions', resource: 'sessions', action: 'manage' },
  
  // Dashboard permissions
  { name: 'dashboard:read', description: 'View dashboard', resource: 'dashboard', action: 'read' },
  
  // Reports permissions
  { name: 'reports:read', description: 'View reports', resource: 'reports', action: 'read' },
  { name: 'reports:create', description: 'Generate reports', resource: 'reports', action: 'create' },
  
  // Analytics permissions
  { name: 'analytics:read', description: 'View analytics', resource: 'analytics', action: 'read' },
];