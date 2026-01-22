import { createApp } from './app';
import { config } from './config';
import { connectDatabase } from './config/database';
import { redis, closeRedis } from './config/redis';
import { initializeEmailTransporter } from './lib/email';
import { scheduleCleanupJobs, closeQueues } from './jobs/queue';
import { logger } from './lib/logger';

const startServer = async (): Promise<void> => {
  try {
    // Connect to MongoDB
    await connectDatabase();
    
    // Verify Redis connection
    await redis.ping();
    logger.info('✅ Redis connection verified');
    
    // Initialize email transporter
    initializeEmailTransporter();
    
    // Schedule background jobs
    await scheduleCleanupJobs();
    
    // Create Express app
    const app = createApp();
    
    // Start server
    const server = app.listen(config.port, () => {
      logger.info(`
╔════════════════════════════════════════════════════════════╗
║                                                            ║
║   🚀 Phoniq API Server                                     ║
║                                                            ║
║   Environment: ${config.env.padEnd(40)}║
║   Port: ${config.port.toString().padEnd(47)}║
║   URL: ${config.appUrl.padEnd(48)}║
║                                                            ║
${config.isDevelopment ? '║   📚 API Docs: ' + (config.appUrl + '/api-docs').padEnd(40) + '║\n' : ''}║                                                            ║
╚════════════════════════════════════════════════════════════╝
      `);
    });

    // Graceful shutdown
    const gracefulShutdown = async (signal: string) => {
      logger.info(`\n${signal} received. Starting graceful shutdown...`);
      
      server.close(async () => {
        logger.info('HTTP server closed');
        
        try {
          await closeQueues();
          await closeRedis();
          
          const mongoose = await import('mongoose');
          await mongoose.default.connection.close();
          logger.info('MongoDB connection closed');
          
          logger.info('Graceful shutdown completed');
          process.exit(0);
        } catch (error) {
          logger.error('Error during shutdown:', error);
          process.exit(1);
        }
      });

      // Force shutdown after 30 seconds
      setTimeout(() => {
        logger.error('Forced shutdown after timeout');
        process.exit(1);
      }, 30000);
    };

    process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
    process.on('SIGINT', () => gracefulShutdown('SIGINT'));

    // Unhandled rejection handler
    process.on('unhandledRejection', (reason: any) => {
      logger.error('Unhandled Rejection:', reason);
    });

    // Uncaught exception handler
    process.on('uncaughtException', (error: Error) => {
      logger.error('Uncaught Exception:', error);
      process.exit(1);
    });

  } catch (error) {
    logger.error('Failed to start server:', error);
    process.exit(1);
  }
};

startServer();