#!/usr/bin/env node

/**
 * Test script for Email Service (v2 - No API key, worker-based)
 * This simulates the Spring Boot app queueing jobs to Redis
 */

import { Queue } from 'bullmq';

const REDIS_HOST = process.env.REDIS_HOST || 'localhost';
const REDIS_PORT = parseInt(process.env.REDIS_PORT || '6379', 10);
const EMAIL_SERVICE_URL = process.env.EMAIL_SERVICE_URL || 'http://localhost:3000';

const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
};

function log(color, message) {
  console.log(`${color}${message}${colors.reset}`);
}

// Create queue connection
const emailQueue = new Queue('email', {
  connection: {
    host: REDIS_HOST,
    port: REDIS_PORT,
  },
});

async function testHealthCheck() {
  log(colors.blue, '\n🔍 Testing email service health check...');
  
  try {
    const response = await fetch(`${EMAIL_SERVICE_URL}/health`);
    const data = await response.json();
    
    if (response.ok && data.status === 'ok') {
      log(colors.green, '✓ Email service is healthy');
      console.log(data);
      return true;
    } else {
      log(colors.red, '✗ Health check failed');
      console.log(data);
      return false;
    }
  } catch (error) {
    log(colors.red, `✗ Health check error: ${error.message}`);
    return false;
  }
}

async function testQueueJobs() {
  log(colors.blue, '\n📬 Testing job queueing (simulating Spring Boot)...');
  
  const testJobs = [
    {
      type: 'verify_email',
      email: 'verify@example.com',
      name: 'Verify User',
      verificationUrl: 'https://app.example.com/verify?token=abc123',
    },
    {
      type: 'password_reset',
      email: 'reset@example.com',
      name: 'Reset User',
      resetUrl: 'https://app.example.com/reset?token=xyz789',
    },
    {
      type: 'welcome',
      email: 'welcome@example.com',
      name: 'Welcome User',
      appUrl: 'https://app.example.com',
    },
    {
      type: 'notification',
      email: 'notify@example.com',
      name: 'Notify User',
      subject: 'Test Notification',
      message: 'This is a test notification message',
    },
  ];
  
  let passed = 0;
  const jobIds = [];
  
  for (const jobData of testJobs) {
    try {
      const job = await emailQueue.add('send-email', jobData, {
        jobId: `email-${Date.now()}-${Math.random().toString(36).substring(7)}`,
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 2000,
        },
      });
      
      log(colors.green, `  ✓ ${jobData.type} queued: ${job.id}`);
      jobIds.push(job.id);
      passed++;
      
      // Small delay between jobs
      await new Promise(resolve => setTimeout(resolve, 100));
      
    } catch (error) {
      log(colors.red, `  ✗ ${jobData.type} error: ${error.message}`);
    }
  }
  
  log(colors.yellow, `\n  Queued ${passed}/${testJobs.length} jobs. Worker will process them.`);
  
  return passed === testJobs.length;
}

async function testDirectAPI() {
  log(colors.blue, '\n🔧 Testing direct email service API...');
  
  try {
    const response = await fetch(`${EMAIL_SERVICE_URL}/send-email`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        templateId: 5,
        to: [{ email: 'direct@example.com', name: 'Direct Test' }],
        params: {
          FIRSTNAME: 'Direct Test',
          VERIFY_URL: 'https://app.example.com/verify?token=direct',
        },
      }),
    });
    
    const data = await response.json();
    
    if (response.status === 401) {
      log(colors.yellow, '  ⚠ API returned 401 (expected without valid Brevo key)');
      return true;
    } else if (response.ok) {
      log(colors.green, '  ✓ Email sent directly via API');
      console.log(data);
      return true;
    } else {
      log(colors.red, `  ✗ Unexpected response: ${response.status}`);
      console.log(data);
      return false;
    }
  } catch (error) {
    log(colors.red, `  ✗ Error: ${error.message}`);
    return false;
  }
}

async function runTests() {
  log(colors.yellow, '═══════════════════════════════════════');
  log(colors.yellow, '  Email Service Test Suite v2');
  log(colors.yellow, '  (Worker-based, no API key)');
  log(colors.yellow, '═══════════════════════════════════════');
  log(colors.yellow, `  Email Service: ${EMAIL_SERVICE_URL}`);
  log(colors.yellow, `  Redis: ${REDIS_HOST}:${REDIS_PORT}`);
  log(colors.yellow, '═══════════════════════════════════════');
  
  const results = [];
  
  results.push(await testHealthCheck());
  results.push(await testQueueJobs());
  results.push(await testDirectAPI());
  
  const passed = results.filter(r => r).length;
  const total = results.length;
  
  log(colors.yellow, '\n═══════════════════════════════════════');
  if (passed === total) {
    log(colors.green, `  ✓ All tests passed (${passed}/${total})`);
  } else {
    log(colors.red, `  ✗ Some tests failed (${passed}/${total})`);
  }
  log(colors.yellow, '═══════════════════════════════════════');
  log(colors.blue, '\n💡 Check worker logs to see job processing');
  log(colors.yellow, '═══════════════════════════════════════\n');
  
  await emailQueue.close();
  process.exit(passed === total ? 0 : 1);
}

runTests();
