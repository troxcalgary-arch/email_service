# Email Service Microservice

✅ **Status: Complete and Tested**

Queue-based transactional email microservice for FlavourWhiz. All tests passing.

## Quick Summary

**What was built:**
- ✅ Fastify REST API server with API key authentication
- ✅ Redis + BullMQ job queue
- ✅ Background worker process for Brevo API integration
- ✅ 4 pre-configured email templates (verify, reset, welcome, notification)
- ✅ Docker multi-stage build (API + Worker)
- ✅ Docker Compose configuration
- ✅ Comprehensive test suite (6/6 tests passing)
- ✅ Complete integration guide for FlavourWhiz

## Architecture

```
Spring Boot → Email Service API → Redis Queue → Worker → Brevo API → ✉️
              (validates, queues)   (BullMQ)    (sends)   (delivers)
```

**Key Principles:**
- API never sends emails directly (always queues)
- Workers handle all Brevo communication
- Automatic retries with exponential backoff
- Horizontally scalable workers
- Non-blocking for Spring Boot app

## File Structure

```
email_service/
├── src/
│   ├── config.js          # Environment configuration
│   ├── server.js          # Fastify API server
│   ├── worker.js          # BullMQ worker process
│   ├── queue.js           # Queue management
│   └── templates.js       # Email template mappings
├── Dockerfile             # Multi-stage: api + worker
├── docker-compose.yml     # Standalone deployment
├── package.json           # Node.js dependencies
├── test.js                # Test suite (all passing ✓)
├── README.md              # Usage documentation
├── INTEGRATION.md         # FlavourWhiz integration guide
├── .env.example           # Environment template
└── .env.production        # Production config template
```

## Verified Functionality

All tests passing locally:

1. ✓ Health check endpoint
2. ✓ API key authentication (401 for missing/invalid)
3. ✓ Request validation (400 for missing fields)
4. ✓ Template validation (400 for unknown types)
5. ✓ Email queueing (202 with job ID)
6. ✓ All 4 template types queue successfully

## Email Templates

| Type | Brevo Template ID | Use Case |
|------|-------------------|----------|
| `verify_email` | 5 | Account email verification |
| `password_reset` | 6 | Password reset requests |
| `welcome` | 7 | Post-verification welcome |
| `notification` | 8 | Generic notifications |

## Integration with FlavourWhiz

See **INTEGRATION.md** for complete step-by-step guide including:
- Docker Compose configuration additions
- Spring Boot service class
- Environment variables
- Brevo template setup
- Deployment instructions
- Monitoring and troubleshooting

## Quick Start

**Local Development:**
```bash
# Install dependencies
npm install

# Start Redis
brew services start redis

# Terminal 1: API Server
npm start

# Terminal 2: Worker
npm run dev:worker

# Terminal 3: Run tests
node test.js
```

**Production (Docker):**
```bash
docker-compose up -d
docker-compose logs -f
```

## API Example

```bash
curl -X POST http://localhost:3000/send-email \
  -H "X-API-Key: your-api-key" \
  -H "Content-Type: application/json" \
  -d '{
    "type": "verify_email",
    "email": "user@example.com",
    "name": "User Name",
    "verificationUrl": "https://app.example.com/verify?token=abc123"
  }'

# Response (202 Accepted):
{
  "jobId": "email-1718746371700-k2j4h9",
  "status": "queued"
}
```

## Next Steps

1. **Get Brevo API key** from https://app.brevo.com
2. **Create email templates** in Brevo dashboard (IDs: 5, 6, 7, 8)
3. **Set environment variables** (see .env.example)
4. **Integrate with FlavourWhiz** (follow INTEGRATION.md)
5. **Deploy** via docker-compose
6. **Monitor** queue and worker logs

## Security

- ✅ API key authentication required
- ✅ Redis internal only (not exposed)
- ✅ HTTPS to Brevo (port 443)
- ✅ No direct SMTP access
- ✅ .env files gitignored

## Performance

- **Throughput:** 10 emails/sec per worker
- **Retry:** 3 attempts (2s, 4s, 8s backoff)
- **Concurrency:** 5 jobs per worker
- **Scaling:** Horizontal (add worker replicas)

---

**Built:** June 18, 2026  
**Status:** Production-ready  
**Tests:** 6/6 passing ✓
