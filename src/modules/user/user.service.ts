import { Types } from 'mongoose';
import { User } from './user.model';
import { Role } from '../role/role.model';
import { IUser, IUserPopulated, CreateUserDto, UpdateUserDto, UserResponse } from './user.types';
import { SystemRole } from '../role/role.types';
import { NotFoundError, ConflictError, BadRequestError } from '../../lib/errors';
import { hashPassword } from '../../lib/password';
import { logger } from '../../lib/logger';

export class UserService {
  async findAll(options: {
    page?: number;
    limit?: number;
    search?: string;
    role?: string;
    isActive?: boolean;
  } = {}): Promise<{ users: IUserPopulated[]; total: number; pages: number }> {
    const { page = 1, limit = 10, search, role, isActive } = options;
    const skip = (page - 1) * limit;

    const query: any = {};

    if (search) {
      query.$or = [
        { email: { $regex: search, $options: 'i' } },
        { firstName: { $regex: search, $options: 'i' } },
        { lastName: { $regex: search, $options: 'i' } },
      ];
    }

    if (role) {
      const roleDoc = await Role.findOne({ name: role.toLowerCase() });
      if (roleDoc) {
        query.role = roleDoc._id;
      }
    }

    if (typeof isActive === 'boolean') {
      query.isActive = isActive;
    }

    const [users, total] = await Promise.all([
      User.find(query)
        .populate('role')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit) as unknown as Promise<IUserPopulated[]>,
      User.countDocuments(query),
    ]);

    return {
      users,
      total,
      pages: Math.ceil(total / limit),
    };
  }

  async findById(id: string): Promise<IUserPopulated | null> {
    return User.findById(id).populate('role') as unknown as Promise<IUserPopulated | null>;
  }

  async findByEmail(email: string, includePassword: boolean = false): Promise<IUser | null> {
    const query = User.findOne({ email: email.toLowerCase() }).populate('role');
    
    if (includePassword) {
      query.select('+password');
    }
    
    return query;
  }

  async findByEmailWithSecrets(email: string): Promise<IUser | null> {
    return User.findOne({ email: email.toLowerCase() })
      .populate('role')
      .select('+password +twoFactorSecret +backupCodes');
  }

  async create(data: CreateUserDto): Promise<IUserPopulated> {
    const existingUser = await User.findOne({ email: data.email.toLowerCase() });
    if (existingUser) {
      throw new ConflictError('User with this email already exists');
    }

    let roleDoc = await Role.findOne({ name: (data.role || SystemRole.USER).toLowerCase() });
    if (!roleDoc) {
      roleDoc = await Role.findOne({ name: SystemRole.USER });
    }

    if (!roleDoc) {
      throw new BadRequestError('Default role not found. Please run seed first.');
    }

    const user = await User.create({
      email: data.email.toLowerCase(),
      password: data.password,
      firstName: data.firstName,
      lastName: data.lastName,
      role: roleDoc._id,
    });

    return this.findById(user._id.toString()) as Promise<IUserPopulated>;
  }

  async update(id: string, data: UpdateUserDto): Promise<IUserPopulated> {
    const user = await User.findById(id);
    if (!user) {
      throw new NotFoundError('User not found');
    }

    const updateData: any = {};

    if (data.firstName) updateData.firstName = data.firstName;
    if (data.lastName) updateData.lastName = data.lastName;
    if (typeof data.isActive === 'boolean') updateData.isActive = data.isActive;

    if (data.email && data.email !== user.email) {
      const existingUser = await User.findOne({ email: data.email.toLowerCase() });
      if (existingUser) {
        throw new ConflictError('Email already in use');
      }
      updateData.email = data.email.toLowerCase();
      updateData.isEmailVerified = false;
    }

    if (data.role) {
      const roleDoc = await Role.findOne({ name: data.role.toLowerCase() });
      if (!roleDoc) {
        throw new BadRequestError('Role not found');
      }
      updateData.role = roleDoc._id;
    }

    await User.findByIdAndUpdate(id, updateData);
    return this.findById(id) as Promise<IUserPopulated>;
  }

  async updatePassword(id: string, newPassword: string): Promise<void> {
    const hashedPassword = await hashPassword(newPassword);
    await User.findByIdAndUpdate(id, {
      password: hashedPassword,
      lastPasswordChange: new Date(),
    });
  }

  async delete(id: string): Promise<void> {
    const user = await User.findById(id).populate('role');
    if (!user) {
      throw new NotFoundError('User not found');
    }

    const role = user.role as any;
    if (role.name === SystemRole.SUPER_ADMIN) {
      const superAdminCount = await this.countSuperAdmins();
      if (superAdminCount <= 1) {
        throw new BadRequestError('Cannot delete the last super admin');
      }
    }

    await User.findByIdAndDelete(id);
  }

  async countSuperAdmins(): Promise<number> {
    const superAdminRole = await Role.findOne({ name: SystemRole.SUPER_ADMIN });
    if (!superAdminRole) return 0;
    return User.countDocuments({ role: superAdminRole._id });
  }

  async verifyEmail(id: string): Promise<void> {
    await User.findByIdAndUpdate(id, { isEmailVerified: true });
  }

  async enableTwoFactor(id: string, secret: string, backupCodes: string[]): Promise<void> {
    await User.findByIdAndUpdate(id, {
      twoFactorEnabled: true,
      twoFactorSecret: secret,
      backupCodes,
    });
  }

  async disableTwoFactor(id: string): Promise<void> {
    await User.findByIdAndUpdate(id, {
      twoFactorEnabled: false,
      $unset: { twoFactorSecret: 1, backupCodes: 1 },
    });
  }

  async useBackupCode(id: string, code: string): Promise<boolean> {
    const user = await User.findById(id).select('+backupCodes');
    if (!user || !user.backupCodes) return false;

    const codeIndex = user.backupCodes.indexOf(code);
    if (codeIndex === -1) return false;

    user.backupCodes.splice(codeIndex, 1);
    await user.save();
    return true;
  }

  formatUserResponse(user: IUserPopulated): UserResponse {
    const role = user.role as any;
    return {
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
      isActive: user.isActive,
      isEmailVerified: user.isEmailVerified,
      twoFactorEnabled: user.twoFactorEnabled,
      lastLogin: user.lastLogin,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }
}

export const userService = new UserService();