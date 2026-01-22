import { Queue, Worker, Job } from 'bullmq';
import { redis } from '../config/redis';
import { logger } from '../lib/logger';

const connection = {
  host: redis.options.host,
  port: redis.options.port,
  password: redis.options.password,
};

// Email Queue
export const emailQueue = new Queue('email', { connection });

// Process email jobs
export const emailWorker = new Worker(
  'email',
  async (job: Job) => {
    const { type, data } = job.data;
    
    logger.info(`Processing email job: ${type}`, { jobId: job.id });
    
    const { sendEmail, emailTemplates } = await import('../lib/email');
    
    switch (type) {
      case 'verification':
        await sendEmail({
          to: data.to,
          subject: data.subject,
          html: emailTemplates.verifyEmail(data.name, data.url),
        });
        break;
      
      case 'password_reset':
        await sendEmail({
          to: data.to,
          subject: data.subject,
          html: emailTemplates.resetPassword(data.name, data.url),
        });
        break;
      
      case 'password_changed':
        await sendEmail({
          to: data.to,
          subject: data.subject,
          html: emailTemplates.passwordChanged(data.name),
        });
        break;
      
      case 'login_alert':
        await sendEmail({
          to: data.to,
          subject: data.subject,
          html: emailTemplates.loginAlert(data.name, data.ip, data.userAgent, data.time),
        });
        break;
      
      default:
        logger.warn(`Unknown email type: ${type}`);
    }
    
    logger.info(`Email job completed: ${type}`, { jobId: job.id });
  },
  {
    connection,
    concurrency: 5,
  }
);

emailWorker.on('completed', (job) => {
  logger.debug(`Email job ${job.id} completed`);
});

emailWorker.on('failed', (job, err) => {
  logger.error(`Email job ${job?.id} failed:`, err);
});

// Helper functions to add jobs
export const queueEmail = async (type: string, data: any, options?: any) => {
  return emailQueue.add(type, { type, data }, {
    attempts: 3,
    backoff: {
      type: 'exponential',
      delay: 1000,
    },
    ...options,
  });
};

// Cleanup job
export const cleanupQueue = new Queue('cleanup', { connection });

export const cleanupWorker = new Worker(
  'cleanup',
  async (job: Job) => {
    const { type } = job.data;
    
    logger.info(`Processing cleanup job: ${type}`, { jobId: job.id });
    
    switch (type) {
      case 'expired_sessions':
        // Sessions are automatically cleaned up via TTL index
        logger.info('Session cleanup completed');
        break;
      
      case 'expired_tokens':
        // Tokens are automatically cleaned up via TTL index
        logger.info('Token cleanup completed');
        break;
      
      case 'old_audit_logs':
        const { AuditLog } = await import('../modules/security/audit.model');
        const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
        const result = await AuditLog.deleteMany({ createdAt: { $lt: thirtyDaysAgo } });
        logger.info(`Deleted ${result.deletedCount} old audit logs`);
        break;
      
      default:
        logger.warn(`Unknown cleanup type: ${type}`);
    }
  },
  { connection }
);

// Schedule recurring cleanup jobs
export const scheduleCleanupJobs = async () => {
  // Clean old audit logs daily at midnight
  await cleanupQueue.add(
    'old_audit_logs',
    { type: 'old_audit_logs' },
    {
      repeat: {
        pattern: '0 0 * * *', // Every day at midnight
      },
    }
  );
  
  logger.info('Cleanup jobs scheduled');
};

// Graceful shutdown
export const closeQueues = async () => {
  await emailQueue.close();
  await emailWorker.close();
  await cleanupQueue.close();
  await cleanupWorker.close();
  logger.info('Queues closed');
};