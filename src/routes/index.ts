import { Router, Request, Response } from 'express';
import authRoutes from '../modules/auth/auth.routes';
import userRoutes from '../modules/user/user.routes';
import roleRoutes from '../modules/role/role.routes';
import securityRoutes from '../modules/security/security.routes';
import { authenticate } from '../middleware/authenticate';
import { authorize } from '../middleware/authorize';

const router = Router();

/**
 * @swagger
 * /api/health:
 *   get:
 *     summary: Health check endpoint
 *     tags: [Health]
 *     responses:
 *       200:
 *         description: Server is healthy
 */
router.get('/health', (req: Request, res: Response) => {
  res.json({
    success: true,
    message: 'Phoniq API is running',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
});

// Auth routes (public + protected)
router.use('/auth', authRoutes);

// User routes (protected)
router.use('/users', userRoutes);

// Role routes (protected, admin only)
router.use('/roles', roleRoutes);

// Security routes (protected)
router.use('/security', securityRoutes);

/**
 * @swagger
 * /api/dashboard:
 *   get:
 *     summary: Dashboard data (requires authentication)
 *     tags: [Dashboard]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Dashboard data
 */
router.get('/dashboard', authenticate, authorize('dashboard:read'), (req: Request, res: Response) => {
  res.json({
    success: true,
    message: 'Welcome to the dashboard',
    data: {
      user: {
        id: req.user!._id.toString(),
        email: req.user!.email,
        name: `${req.user!.firstName} ${req.user!.lastName}`,
      },
      stats: {
        totalUsers: 150,
        activeUsers: 120,
        newUsersToday: 5,
      },
    },
  });
});

/**
 * @swagger
 * /api/reports:
 *   get:
 *     summary: Get reports (requires reports:read permission)
 *     tags: [Reports]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Reports data
 */
router.get('/reports', authenticate, authorize('reports:read'), (req: Request, res: Response) => {
  res.json({
    success: true,
    message: 'Reports retrieved',
    data: {
      reports: [
        { id: 1, name: 'Monthly Sales Report', date: '2024-01-01' },
        { id: 2, name: 'User Activity Report', date: '2024-01-15' },
        { id: 3, name: 'System Health Report', date: '2024-01-20' },
      ],
    },
  });
});

/**
 * @swagger
 * /api/analytics:
 *   get:
 *     summary: Get analytics (requires analytics:read permission)
 *     tags: [Analytics]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Analytics data
 */
router.get('/analytics', authenticate, authorize('analytics:read'), (req: Request, res: Response) => {
  res.json({
    success: true,
    message: 'Analytics retrieved',
    data: {
      pageViews: 15000,
      uniqueVisitors: 5000,
      avgSessionDuration: '5m 30s',
      bounceRate: '35%',
      topPages: [
        { page: '/dashboard', views: 5000 },
        { page: '/reports', views: 3000 },
        { page: '/settings', views: 2000 },
      ],
    },
  });
});

/**
 * @swagger
 * /api/settings:
 *   get:
 *     summary: Get system settings (requires settings:read permission)
 *     tags: [Settings]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Settings data
 */
router.get('/settings', authenticate, authorize('settings:read'), (req: Request, res: Response) => {
  res.json({
    success: true,
    message: 'Settings retrieved',
    data: {
      appName: 'Phoniq',
      maintenanceMode: false,
      allowRegistration: true,
      requireEmailVerification: true,
      sessionTimeout: 30,
      maxLoginAttempts: 5,
    },
  });
});

/**
 * @swagger
 * /api/settings:
 *   put:
 *     summary: Update system settings (requires settings:update permission)
 *     tags: [Settings]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Settings updated
 */
router.put('/settings', authenticate, authorize('settings:update'), (req: Request, res: Response) => {
  res.json({
    success: true,
    message: 'Settings updated successfully',
    data: req.body,
  });
});

/**
 * @swagger
 * /api/admin/stats:
 *   get:
 *     summary: Get admin statistics (super admin only)
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Admin statistics
 */
router.get('/admin/stats', authenticate, authorize('users:manage'), (req: Request, res: Response) => {
  res.json({
    success: true,
    message: 'Admin statistics retrieved',
    data: {
      totalUsers: 500,
      activeUsers: 450,
      totalRoles: 5,
      totalPermissions: 25,
      activeSessions: 120,
      systemHealth: 'healthy',
      serverUptime: process.uptime(),
      memoryUsage: process.memoryUsage(),
    },
  });
});

export default router;