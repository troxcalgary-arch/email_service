# Email Service Microservice - Deployment Checklist

## ✅ Completed

- [x] Project structure created
- [x] Core services implemented:
  - [x] Fastify API server (src/server.js)
  - [x] BullMQ worker (src/worker.js)
  - [x] Redis queue integration (src/queue.js)
  - [x] Template system (src/templates.js)
  - [x] Configuration management (src/config.js)
- [x] Docker support:
  - [x] Multi-stage Dockerfile (API + Worker)
  - [x] Docker Compose configuration
- [x] Test suite created and verified (6/6 passing)
- [x] Documentation:
  - [x] README.md - Usage guide
  - [x] INTEGRATION.md - FlavourWhiz integration steps
  - [x] PROJECT_SUMMARY.md - Overview
- [x] Local testing completed successfully
- [x] Redis installed and configured

## 🔧 Configuration Required

### 1. Brevo Setup (Required before deployment)

**Action:** Create account and templates at https://app.brevo.com

1. Sign up / log in to Brevo
2. Go to **Settings** → **SMTP & API** → **API Keys**
3. Generate new API key
4. Go to **Transactional** → **Templates**
5. Create 4 templates with these IDs:

| Template ID | Name | Purpose | Required Variables |
|-------------|------|---------|-------------------|
| 5 | Email Verification | Verify new accounts | `FIRSTNAME`, `VERIFY_URL` |
| 6 | Password Reset | Reset password requests | `FIRSTNAME`, `RESET_URL` |
| 7 | Welcome Email | Post-verification welcome | `FIRSTNAME`, `APP_URL` |
| 8 | Notification | Generic notifications | `FIRSTNAME`, `SUBJECT`, `MESSAGE` |

**Template example (ID 5 - Verification):**
```
Subject: Verify your FlavourWhiz account

Hi {{params.FIRSTNAME}},

Welcome to FlavourWhiz! Please verify your email address by clicking the link below:

[Verify Email]({{params.VERIFY_URL}})

If you didn't create this account, you can safely ignore this email.

Thanks,
The FlavourWhiz Team
```

### 2. Environment Variables

**Create `.env` file:**
```bash
cd /Users/andypukhalyk/projects/email_service
cp .env.example .env
```

**Edit `.env` with your values:**
```bash
# Generate secure API key (run this command):
openssl rand -hex 32

# Then update .env:
API_KEY=<paste-generated-key-here>
BREVO_API_KEY=<your-brevo-api-key>
REDIS_HOST=localhost  # or 'redis' in Docker
REDIS_PORT=6379
PORT=3000
LOG_LEVEL=info
NODE_ENV=development
```

### 3. FlavourWhiz Integration

**Update FlavourWhiz .env file:**
```bash
# Add these lines:
EMAIL_SERVICE_API_KEY=<same-api-key-as-above>
EMAIL_SERVICE_URL=http://email-service:3000
BREVO_API_KEY=<your-brevo-api-key>
```

**Add to docker-compose.prod.yml:**

See `INTEGRATION.md` for the complete Docker Compose configuration. Key additions:
- `email-service-redis` - Redis for job queue
- `email-service` - API server
- `email-service-worker` - Background worker (2 replicas)

**Create Spring Boot EmailService class:**

See `INTEGRATION.md` section "Step 5" for the complete Java service class.

## 🚀 Deployment Options

### Option 1: Standalone (for testing)

```bash
cd /Users/andypukhalyk/projects/email_service

# Start Redis
brew services start redis

# Terminal 1: API Server
npm start

# Terminal 2: Worker
npm run dev:worker

# Terminal 3: Test
node test.js
```

### Option 2: Docker Standalone

```bash
cd /Users/andypukhalyk/projects/email_service
docker-compose up -d
docker-compose logs -f
```

### Option 3: Integrated with FlavourWhiz (Production)

```bash
cd /path/to/flavourwhiz-backend

# Build and start all services
docker-compose -f docker-compose.prod.yml up -d --build

# Check email service status
docker-compose -f docker-compose.prod.yml ps email-service
docker-compose -f docker-compose.prod.yml logs -f email-service
docker-compose -f docker-compose.prod.yml logs -f email-service-worker

# Scale workers if needed
docker-compose -f docker-compose.prod.yml up -d --scale email-service-worker=5
```

## 🧪 Testing

### Quick Health Check
```bash
curl http://localhost:3000/health
# Expected: {"status":"ok","timestamp":"..."}
```

### Send Test Email
```bash
curl -X POST http://localhost:3000/send-email \
  -H "X-API-Key: your-api-key" \
  -H "Content-Type: application/json" \
  -d '{
    "type": "verify_email",
    "email": "test@example.com",
    "name": "Test User",
    "verificationUrl": "https://app.example.com/verify?token=test123"
  }'
# Expected: {"jobId":"email-...","status":"queued"}
```

### Run Full Test Suite
```bash
cd /Users/andypukhalyk/projects/email_service
node test.js
# Expected: ✓ All tests passed (6/6)
```

### Monitor Queue
```bash
# Connect to Redis
redis-cli
# or in Docker:
docker-compose exec email-service-redis redis-cli

# Check queue status
> KEYS bull:email:*
> LLEN bull:email:waiting
> LLEN bull:email:active
> LLEN bull:email:completed
> LLEN bull:email:failed
```

## 📊 Monitoring

### View Logs
```bash
# Docker standalone
docker-compose logs -f api
docker-compose logs -f worker

# Docker with FlavourWhiz
docker-compose -f docker-compose.prod.yml logs -f email-service
docker-compose -f docker-compose.prod.yml logs -f email-service-worker
```

### Check Performance
```bash
# Container stats
docker stats email-service-api email-service-worker email-service-redis

# Queue metrics
redis-cli
> INFO stats
> LLEN bull:email:completed
```

## 🔒 Security Checklist

- [ ] Generate strong random API key (32+ hex characters)
- [ ] Store API keys in .env (never commit)
- [ ] Verify .env is in .gitignore
- [ ] Use same API key in both services
- [ ] Rotate keys periodically in production
- [ ] Restrict Redis to internal network only
- [ ] Enable Redis AUTH in production if exposed
- [ ] Review Brevo API key permissions
- [ ] Set up firewall rules (only internal access to email service)

## 🐛 Troubleshooting

### Problem: Worker not processing jobs

**Check:**
```bash
docker-compose logs worker
redis-cli LLEN bull:email:waiting  # Should decrease over time
```

**Solutions:**
- Verify BREVO_API_KEY is correct
- Check worker is running: `docker-compose ps`
- Verify Redis connection in worker logs
- Scale up workers if queue is large

### Problem: API returns 401

**Solutions:**
- Verify X-API-Key header is sent
- Check API_KEY matches in both .env files
- Confirm header name is exactly `X-API-Key`

### Problem: Brevo API errors

**Solutions:**
- Verify API key has "Send transactional emails" permission
- Check template IDs match (5, 6, 7, 8)
- Verify template variables match in Brevo dashboard
- Review worker logs for specific error messages

### Problem: Spring Boot can't connect

**Solutions:**
- Verify both services on same Docker network
- Check service name is `email-service` in URL
- Test from backend container: `docker exec -it flavourwhiz-backend curl http://email-service:3000/health`
- Review Docker network: `docker network inspect flavourwhiz-network`

## 📈 Performance Tuning

### Scale Workers
```bash
# Docker Compose
docker-compose up -d --scale worker=5

# FlavourWhiz integration
docker-compose -f docker-compose.prod.yml up -d --scale email-service-worker=5
```

### Adjust Rate Limits

Edit `src/worker.js`:
```javascript
// Line ~70
limiter: {
  max: 20,        // Increase from 10
  duration: 1000, // emails per second
}
```

### Increase Concurrency

Edit `src/worker.js`:
```javascript
// Line ~67
concurrency: 10,  // Increase from 5
```

## 🎯 Next Steps

1. [ ] Complete Brevo setup (account + 4 templates)
2. [ ] Configure environment variables
3. [ ] Test locally with `node test.js`
4. [ ] Integrate with FlavourWhiz (follow INTEGRATION.md)
5. [ ] Deploy to production
6. [ ] Send test emails through Spring Boot
7. [ ] Monitor queue and worker logs
8. [ ] Set up alerting for failed emails (optional)

## 📚 Documentation

- **README.md** - Full usage documentation
- **INTEGRATION.md** - FlavourWhiz integration guide (step-by-step)
- **PROJECT_SUMMARY.md** - Quick overview
- **DEPLOYMENT.md** - This file

## ✨ Features

- ✅ Queue-based (never blocks API requests)
- ✅ Automatic retries (3 attempts, exponential backoff)
- ✅ Horizontally scalable workers
- ✅ API key authentication
- ✅ Template system (easily add more)
- ✅ Health check endpoint
- ✅ Structured logging (Pino)
- ✅ Docker support
- ✅ Production-ready
- ✅ Fully tested

---

**Status:** Ready for deployment after Brevo configuration  
**Location:** `/Users/andypukhalyk/projects/email_service`  
**Tests:** 6/6 passing ✓  
**Last Updated:** 2026-06-18
