import Fastify from 'fastify';
import cors from '@fastify/cors';
import { config } from './config.js';

const fastify = Fastify({
  logger: {
    level: config.log.level,
    transport: config.nodeEnv === 'development' ? {
      target: 'pino-pretty',
      options: {
        translateTime: 'HH:MM:ss Z',
        ignore: 'pid,hostname',
      },
    } : undefined,
  },
});

// CORS
await fastify.register(cors, {
  origin: true,
});

// Health check
fastify.get('/health', async (request, reply) => {
  return { status: 'ok', timestamp: new Date().toISOString() };
});

// Send email endpoint (internal only, called by worker)
fastify.post('/send-email', async (request, reply) => {
  try {
    const { templateId, to, params } = request.body;
    
    // Validate required fields
    if (!templateId) {
      return reply.code(400).send({ 
        error: 'Bad Request', 
        message: 'Missing required field: templateId' 
      });
    }
    
    if (!to || !Array.isArray(to) || to.length === 0) {
      return reply.code(400).send({ 
        error: 'Bad Request', 
        message: 'Missing or invalid required field: to' 
      });
    }
    
    // Send via Brevo
    const response = await fetch(config.brevo.apiUrl, {
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'api-key': config.brevo.apiKey,
      },
      body: JSON.stringify({
        templateId,
        to,
        params: params || {},
      }),
    });
    
    if (!response.ok) {
      const errorText = await response.text();
      request.log.error({ status: response.status, error: errorText }, 'Brevo API error');
      return reply.code(response.status).send({ 
        error: 'Brevo API Error', 
        message: errorText 
      });
    }
    
    const result = await response.json();
    
    request.log.info({ 
      messageId: result.messageId, 
      to: to[0].email 
    }, 'Email sent via Brevo');
    
    return reply.code(200).send({ 
      success: true,
      messageId: result.messageId,
      timestamp: new Date().toISOString(),
    });
    
  } catch (error) {
    request.log.error(error, 'Failed to send email');
    return reply.code(500).send({ 
      error: 'Internal Server Error', 
      message: error.message 
    });
  }
});

// Start server
const start = async () => {
  try {
    await fastify.listen({ 
      port: config.port, 
      host: '0.0.0.0' 
    });
    fastify.log.info(`Email service listening on port ${config.port}`);
  } catch (err) {
    fastify.log.error(err);
    process.exit(1);
  }
};

start();
