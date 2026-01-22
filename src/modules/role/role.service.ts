import { Types } from 'mongoose';
import { Role } from './role.model';
import { Permission } from '../permission/permission.model';
import { IRole, IRolePopulated, CreateRoleDto, UpdateRoleDto, SystemRole } from './role.types';
import { NotFoundError, ConflictError, BadRequestError } from '../../lib/errors';
import { logger } from '../../lib/logger';

export class RoleService {
  async findAll(includeInactive: boolean = false): Promise<IRolePopulated[]> {
    const query = includeInactive ? {} : { isActive: true };
    return Role.find(query)
      .populate('permissions')
      .sort({ name: 1 }) as unknown as Promise<IRolePopulated[]>;
  }

  async findById(id: string): Promise<IRolePopulated | null> {
    return Role.findById(id).populate('permissions') as unknown as Promise<IRolePopulated | null>;
  }

  async findByName(name: string): Promise<IRolePopulated | null> {
    return Role.findOne({ name: name.toLowerCase() })
      .populate('permissions') as unknown as Promise<IRolePopulated | null>;
  }

  async create(data: CreateRoleDto): Promise<IRolePopulated> {
    const existing = await Role.findOne({ name: data.name.toLowerCase() });
    if (existing) {
      throw new ConflictError('Role with this name already exists');
    }

    const permissionDocs = await Permission.find({ name: { $in: data.permissions } });
    if (permissionDocs.length !== data.permissions.length) {
      throw new BadRequestError('Some permissions do not exist');
    }

    const role = await Role.create({
      name: data.name.toLowerCase(),
      displayName: data.displayName,
      description: data.description,
      permissions: permissionDocs.map(p => p._id),
      isSystem: false,
    });

    return this.findById(role._id.toString()) as Promise<IRolePopulated>;
  }

  async update(id: string, data: UpdateRoleDto): Promise<IRolePopulated> {
    const role = await Role.findById(id);
    if (!role) {
      throw new NotFoundError('Role not found');
    }

    if (role.isSystem && data.permissions) {
      throw new BadRequestError('Cannot modify permissions of system role');
    }

    const updateData: any = {};

    if (data.displayName) updateData.displayName = data.displayName;
    if (data.description) updateData.description = data.description;
    if (typeof data.isActive === 'boolean') updateData.isActive = data.isActive;

    if (data.permissions) {
      const permissionDocs = await Permission.find({ name: { $in: data.permissions } });
      if (permissionDocs.length !== data.permissions.length) {
        throw new BadRequestError('Some permissions do not exist');
      }
      updateData.permissions = permissionDocs.map(p => p._id);
    }

    await Role.findByIdAndUpdate(id, updateData);
    return this.findById(id) as Promise<IRolePopulated>;
  }

  async delete(id: string): Promise<void> {
    const role = await Role.findById(id);
    if (!role) {
      throw new NotFoundError('Role not found');
    }

    if (role.isSystem) {
      throw new BadRequestError('Cannot delete system role');
    }

    await Role.findByIdAndDelete(id);
  }

  async hasPermission(roleId: string, permissionName: string): Promise<boolean> {
    const role = await this.findById(roleId);
    if (!role) return false;

    return role.permissions.some(p => 
      p.name === permissionName || 
      p.name === `${permissionName.split(':')[0]}:manage`
    );
  }

  async hasAnyPermission(roleId: string, permissionNames: string[]): Promise<boolean> {
    const role = await this.findById(roleId);
    if (!role) return false;

    const rolePermissions = role.permissions.map(p => p.name);
    return permissionNames.some(perm => {
      const resource = perm.split(':')[0];
      return rolePermissions.includes(perm) || rolePermissions.includes(`${resource}:manage`);
    });
  }

  async seedRoles(): Promise<void> {
    const existingCount = await Role.countDocuments();
    if (existingCount > 0) {
      logger.info('Roles already seeded');
      return;
    }

    const allPermissions = await Permission.find();
    const permissionMap = new Map(allPermissions.map(p => [p.name, p._id]));

    const roles = [
      {
        name: SystemRole.SUPER_ADMIN,
        displayName: 'Super Administrator',
        description: 'Full system access with all permissions',
        permissions: allPermissions.map(p => p._id),
        isSystem: true,
      },
      {
        name: SystemRole.ADMIN,
        displayName: 'Administrator',
        description: 'Administrative access to manage users and settings',
        permissions: [
          'users:manage',
          'roles:read',
          'settings:read',
          'settings:update',
          'audit_logs:read',
          'sessions:manage',
          'dashboard:read',
          'reports:read',
          'reports:create',
          'analytics:read',
        ].map(name => permissionMap.get(name)).filter(Boolean),
        isSystem: true,
      },
      {
        name: SystemRole.MANAGER,
        displayName: 'Manager',
        description: 'Manager access with limited administrative capabilities',
        permissions: [
          'users:read',
          'users:update',
          'roles:read',
          'dashboard:read',
          'reports:read',
          'analytics:read',
        ].map(name => permissionMap.get(name)).filter(Boolean),
        isSystem: true,
      },
      {
        name: SystemRole.USER,
        displayName: 'User',
        description: 'Standard user access',
        permissions: [
          'dashboard:read',
        ].map(name => permissionMap.get(name)).filter(Boolean),
        isSystem: true,
      },
      {
        name: SystemRole.GUEST,
        displayName: 'Guest',
        description: 'Limited guest access',
        permissions: [],
        isSystem: true,
      },
    ];

    await Role.insertMany(roles);
    logger.info(`Seeded ${roles.length} roles`);
  }
}

export const roleService = new RoleService();