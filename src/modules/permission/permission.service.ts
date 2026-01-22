import { Permission } from './permission.model';
import { IPermission, DEFAULT_PERMISSIONS } from './permission.types';
import { logger } from '../../lib/logger';

export class PermissionService {
  async findAll(): Promise<IPermission[]> {
    return Permission.find().sort({ resource: 1, action: 1 });
  }

  async findById(id: string): Promise<IPermission | null> {
    return Permission.findById(id);
  }

  async findByName(name: string): Promise<IPermission | null> {
    return Permission.findOne({ name: name.toLowerCase() });
  }

  async findByNames(names: string[]): Promise<IPermission[]> {
    return Permission.find({ name: { $in: names.map(n => n.toLowerCase()) } });
  }

  async findByResource(resource: string): Promise<IPermission[]> {
    return Permission.find({ resource });
  }

  async seedPermissions(): Promise<void> {
    const existingCount = await Permission.countDocuments();
    
    if (existingCount > 0) {
      logger.info('Permissions already seeded');
      return;
    }

    await Permission.insertMany(DEFAULT_PERMISSIONS);
    logger.info(`Seeded ${DEFAULT_PERMISSIONS.length} permissions`);
  }

  async getAllPermissionNames(): Promise<string[]> {
    const permissions = await Permission.find().select('name');
    return permissions.map(p => p.name);
  }
}

export const permissionService = new PermissionService();