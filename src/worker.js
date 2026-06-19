import { Worker } from 'bullmq';
import pino from 'pino';
import dotenv from 'dotenv';
import { getTemplate } from './templates.js';

dotenv.config();

const config = {
  redis: {
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT || '6379', 10),
    password: process.env.REDIS_PASSWORD || undefined,
  },
  emailService: {
    url: process.env.EMAIL_SERVICE_URL || 'http://localhost:3000',
  },
  log: {
    level: process.env.LOG_LEVEL || 'info',
  },
  nodeEnv: process.env.NODE_ENV || 'development',
};

const logger = pino({
  level: config.log.level,
  transport: config.nodeEnv === 'development' ? {
    target: 'pino-pretty',
    options: {
      translateTime: 'HH:MM:ss Z',
      ignore: 'pid,hostname',
    },
  } : undefined,
});

/**
 * Send email via Email Service
 */
async function sendEmailViaService(templateId, payload) {
  const response = await fetch(`${config.emailService.url}/send-email`, {
    method: 'POST',
    headers: {
      'Accept': 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      templateId,
      ...payload,
    }),
  });
  
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Email service error: ${response.status} - ${errorText}`);
  }
  
  return await response.json();
}

/**
 * Email worker - connects to main app's Redis
 */
const worker = new Worker(
  'email',
  async (job) => {
    const { type, email, ...data } = job.data;
    
    logger.info({ jobId: job.id, type, email }, 'Processing email job');
    
    try {
      // Get template configuration
      const template = getTemplate(type);
      
      // Map event data to email payload
      const payload = template.map({ email, ...data });
      
      // Send via Email Service
      const result = await sendEmailViaService(template.templateId, payload);
      
      logger.info(
        { jobId: job.id, type, email, messageId: result.messageId }, 
        'Email sent successfully'
      );
      
      return { 
        success: true, 
        messageId: result.messageId,
        timestamp: new Date().toISOString(),
      };
      
    } catch (error) {
      logger.error(
        { jobId: job.id, type, email, error: error.message }, 
        'Failed to send email'
      );
      throw error;
    }
  },
  {
    connection: {
      host: config.redis.host,
      port: config.redis.port,
      password: config.redis.password,
    },
    concurrency: 5,
    limiter: {
      max: 10,
      duration: 1000,
    },
  }
);

worker.on('completed', (job) => {
  logger.info({ jobId: job.id }, 'Job completed');
});

worker.on('failed', (job, err) => {
  logger.error({ jobId: job?.id, error: err.message }, 'Job failed');
});

logger.info({ 
  redis: `${config.redis.host}:${config.redis.port}`,
  emailService: config.emailService.url 
}, 'Email worker started');

// Graceful shutdown
process.on('SIGTERM', async () => {
  logger.info('SIGTERM received, closing worker...');
  await worker.close();
  process.exit(0);
});

process.on('SIGINT', async () => {
  logger.info('SIGINT received, closing worker...');
  await worker.close();
  process.exit(0);
});
