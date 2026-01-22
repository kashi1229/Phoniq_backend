import { Router } from 'express';
import { securityController } from './security.controller';
import { authenticate } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';

const router = Router();

/**
 * @swagger
 * /api/security/audit-logs:
 *   get:
 *     summary: Get all audit logs (Admin only)
 *     tags: [Security]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: userId
 *         schema:
 *           type: string
 *       - in: query
 *         name: action
 *         schema:
 *           type: string
 *       - in: query
 *         name: resource
 *         schema:
 *           type: string
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [success, failure]
 *       - in: query
 *         name: startDate
 *         schema:
 *           type: string
 *           format: date-time
 *       - in: query
 *         name: endDate
 *         schema:
 *           type: string
 *           format: date-time
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: List of audit logs
 */
router.get(
  '/audit-logs',
  authenticate,
  authorize('audit_logs:read'),
  securityController.getAuditLogs
);

/**
 * @swagger
 * /api/security/my-audit-logs:
 *   get:
 *     summary: Get current user's audit logs
 *     tags: [Security]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: List of user's audit logs
 */
router.get(
  '/my-audit-logs',
  authenticate,
  securityController.getMyAuditLogs
);

export default router;