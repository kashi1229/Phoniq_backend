import mongoose from 'mongoose';
import { config } from '../config';
import { connectDatabase, disconnectDatabase } from '../config/database';
import { permissionService } from '../modules/permission/permission.service';
import { roleService } from '../modules/role/role.service';
import { userService } from '../modules/user/user.service';
import { SystemRole } from '../modules/role/role.types';
import { logger } from '../lib/logger';

const seedDatabase = async () => {
  try {
    logger.info('🌱 Starting database seeding...');
    
    // Connect to database
    await connectDatabase();
    
    // Seed permissions
    logger.info('Seeding permissions...');
    await permissionService.seedPermissions();
    
    // Seed roles
    logger.info('Seeding roles...');
    await roleService.seedRoles();
    
    // Create super admin user if not exists
    logger.info('Creating super admin user...');
    const superAdminEmail = 'admin@phoniq.com';
    const existingSuperAdmin = await userService.findByEmail(superAdminEmail);
    
    if (!existingSuperAdmin) {
      const superAdmin = await userService.create({
        email: superAdminEmail,
        password: 'Admin@123456',
        firstName: 'Super',
        lastName: 'Admin',
        role: SystemRole.SUPER_ADMIN,
      });
      
      // Mark email as verified
      await userService.verifyEmail(superAdmin._id.toString());
      
      logger.info(`✅ Super admin created: ${superAdminEmail}`);
      logger.info('   Password: Admin@123456');
      logger.info('   ⚠️  Please change this password immediately!');
    } else {
      logger.info('Super admin already exists');
    }
    
    // Create sample users for testing
    const testUsers = [
      { email: 'admin@test.com', firstName: 'Admin', lastName: 'User', role: SystemRole.ADMIN },
      { email: 'manager@test.com', firstName: 'Manager', lastName: 'User', role: SystemRole.MANAGER },
      { email: 'user@test.com', firstName: 'Regular', lastName: 'User', role: SystemRole.USER },
    ];
    
    for (const userData of testUsers) {
      const existingUser = await userService.findByEmail(userData.email);
      
      if (!existingUser) {
        const user = await userService.create({
          ...userData,
          password: 'Test@123456',
        });
        
        await userService.verifyEmail(user._id.toString());
        logger.info(`✅ Test user created: ${userData.email} (Role: ${userData.role})`);
      }
    }
    
    logger.info('');
    logger.info('🎉 Database seeding completed successfully!');
    logger.info('');
    logger.info('Test accounts created:');
    logger.info('─────────────────────────────────────────');
    logger.info('Super Admin: admin@phoniq.com / Admin@123456');
    logger.info('Admin:       admin@test.com / Test@123456');
    logger.info('Manager:     manager@test.com / Test@123456');
    logger.info('User:        user@test.com / Test@123456');
    logger.info('─────────────────────────────────────────');
    logger.info('');
    
  } catch (error) {
    logger.error('❌ Seeding failed:', error);
    throw error;
  } finally {
    await disconnectDatabase();
    process.exit(0);
  }
};

// Run seed
seedDatabase();