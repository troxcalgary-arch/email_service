import dotenv from 'dotenv';

dotenv.config();

export const config = {
  port: parseInt(process.env.PORT || '3000', 10),
  
  brevo: {
    apiKey: process.env.BREVO_API_KEY,
    apiUrl: 'https://api.brevo.com/v3/smtp/email',
  },
  
  log: {
    level: process.env.LOG_LEVEL || 'info',
  },
  
  nodeEnv: process.env.NODE_ENV || 'development',
};

// Validation
if (!config.brevo.apiKey) {
  throw new Error('BREVO_API_KEY environment variable is required');
}
