# Email Service Microservice v2

Queue-based transactional email service for FlavourWhiz. Worker connects to main app's Redis.

## Architecture v2 (Simplified)

```
Spring Boot → Redis Queue ← Worker → Email Service API → Brevo API → ✉️
  (queues)    (BullMQ)      (fetches)  (Brevo gateway)   (delivers)
```

**Key Changes:**
- ❌ No API key authentication (internal services only)
- ✅ Redis lives in main app (not email service)
- ✅ Worker connects to main app's Redis
- ✅ Email Service is just a Brevo API gateway
- ✅ Spring Boot queues jobs directly to Redis

## Components

1. **Email Service API** - Simple Brevo gateway (no queue, no auth)
2. **Worker** - Connects to main app Redis, calls Email Service API
3. **Main App Redis** - Single Redis instance for all queues

## Quick Start

### Local Development

1. **Start Redis (main app's Redis):**
```bash
brew services start redis
```

2. **Start Email Service API:**
```bash
cd /Users/andypukhalyk/projects/email_service
npm start
```

3. **Start Worker (in separate terminal):**
```bash
cd /Users/andypukhalyk/projects/email_service
npm run dev:worker
```

4. **Run tests:**
```bash
node test.js
```

### Docker (Standalone Testing)

```bash
docker-compose up -d
docker-compose logs -f
```

## Integration with FlavourWhiz

### 1. Add to docker-compose.prod.yml

Your main app already has Redis. Just add the email service and worker:

```yaml
services:
  # ... existing services (postgres, backend, nginx, redis)
  
  # Email Service API (Brevo gateway only)
  email-service:
    build:
      context: ./email_service
      dockerfile: Dockerfile
      target: api
    container_name: email-service-api
    restart: unless-stopped
    environment:
      PORT: 3000
      BREVO_API_KEY: ${BREVO_API_KEY}
      LOG_LEVEL: info
      NODE_ENV: production
    networks:
      - flavourwhiz-network

  # Email Worker (connects to main Redis)
  email-service-worker:
    build:
      context: ./email_service
      dockerfile: Dockerfile
      target: worker
    restart: unless-stopped
    depends_on:
      - email-service
    environment:
      REDIS_HOST: redis  # Your main app's Redis
      REDIS_PORT: 6379
      EMAIL_SERVICE_URL: http://email-service:3000
      LOG_LEVEL: info
      NODE_ENV: production
    networks:
      - flavourwhiz-network
    deploy:
      replicas: 2
```

### 2. Spring Boot Integration

**Add dependency (build.gradle or pom.xml):**

Maven:
```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-data-redis</artifactId>
</dependency>
```

Gradle:
```gradle
implementation 'org.springframework.boot:spring-boot-starter-data-redis'
```

**application.properties:**
```properties
# Redis (existing or add if missing)
spring.redis.host=${REDIS_HOST:localhost}
spring.redis.port=${REDIS_PORT:6379}
```

**EmailQueueService.java:**
```java
package com.flavourwhiz.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.stereotype.Service;

import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class EmailQueueService {
    
    private final RedisTemplate<String, String> redisTemplate;
    private final ObjectMapper objectMapper;
    
    /**
     * Queue email verification
     */
    public void queueVerificationEmail(String email, String name, String verificationToken) {
        Map<String, Object> job = new HashMap<>();
        job.put("type", "verify_email");
        job.put("email", email);
        job.put("name", name);
        job.put("verificationUrl", buildVerificationUrl(verificationToken));
        
        queueJob(job);
        log.info("Verification email queued for: {}", email);
    }
    
    /**
     * Queue password reset
     */
    public void queuePasswordResetEmail(String email, String name, String resetToken) {
        Map<String, Object> job = new HashMap<>();
        job.put("type", "password_reset");
        job.put("email", email);
        job.put("name", name);
        job.put("resetUrl", buildResetUrl(resetToken));
        
        queueJob(job);
        log.info("Password reset email queued for: {}", email);
    }
    
    /**
     * Queue welcome email
     */
    public void queueWelcomeEmail(String email, String name) {
        Map<String, Object> job = new HashMap<>();
        job.put("type", "welcome");
        job.put("email", email);
        job.put("name", name);
        job.put("appUrl", "https://yourdomain.com");
        
        queueJob(job);
        log.info("Welcome email queued for: {}", email);
    }
    
    /**
     * Queue notification email
     */
    public void queueNotificationEmail(String email, String name, String subject, String message) {
        Map<String, Object> job = new HashMap<>();
        job.put("type", "notification");
        job.put("email", email);
        job.put("name", name);
        job.put("subject", subject);
        job.put("message", message);
        
        queueJob(job);
        log.info("Notification email queued for: {}", email);
    }
    
    /**
     * Queue job to Redis (BullMQ format)
     */
    private void queueJob(Map<String, Object> jobData) {
        try {
            String jobId = "email-" + System.currentTimeMillis() + "-" + 
                          UUID.randomUUID().toString().substring(0, 6);
            
            Map<String, Object> bullJob = new HashMap<>();
            bullJob.put("name", "send-email");
            bullJob.put("data", jobData);
            bullJob.put("opts", Map.of(
                "jobId", jobId,
                "attempts", 3,
                "backoff", Map.of("type", "exponential", "delay", 2000)
            ));
            
            String jobJson = objectMapper.writeValueAsString(bullJob);
            
            // Add to BullMQ waiting list
            redisTemplate.opsForList().leftPush("bull:email:waiting", jobId);
            redisTemplate.opsForValue().set("bull:email:" + jobId, jobJson);
            
            log.debug("Job queued to Redis: {}", jobId);
            
        } catch (Exception e) {
            log.error("Failed to queue email job", e);
            // Don't throw - email failures shouldn't break main app flow
        }
    }
    
    private String buildVerificationUrl(String token) {
        return "https://yourdomain.com/verify?token=" + token;
    }
    
    private String buildResetUrl(String token) {
        return "https://yourdomain.com/reset-password?token=" + token;
    }
}
```

**Usage in Controller:**
```java
@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
public class AuthController {
    
    private final EmailQueueService emailQueue;
    private final UserService userService;
    
    @PostMapping("/register")
    public ResponseEntity<?> register(@RequestBody RegisterRequest request) {
        User user = userService.createUser(request);
        String token = userService.generateVerificationToken(user);
        
        // Queue email (non-blocking)
        emailQueue.queueVerificationEmail(user.getEmail(), user.getName(), token);
        
        return ResponseEntity.ok("Registration successful");
    }
}
```

## Email Templates

Same as v1 - configure in `src/templates.js`:

| Type | Template ID | Required Fields |
|------|-------------|-----------------|
| `verify_email` | 5 | `email`, `name`, `verificationUrl` |
| `password_reset` | 6 | `email`, `name`, `resetUrl` |
| `welcome` | 7 | `email`, `name`, `appUrl` |
| `notification` | 8 | `email`, `name`, `subject`, `message` |

## Environment Variables

**Email Service (.env):**
```bash
BREVO_API_KEY=your-brevo-api-key
PORT=3000
LOG_LEVEL=info
NODE_ENV=production
```

**Worker (automatically configured in docker-compose):**
- `REDIS_HOST=redis` (main app's Redis)
- `EMAIL_SERVICE_URL=http://email-service:3000`

## Testing

```bash
# Start services locally
brew services start redis
npm start  # Terminal 1
npm run dev:worker  # Terminal 2

# Run tests (queues jobs like Spring Boot would)
node test.js
```

## Monitoring

```bash
# View queue status
redis-cli
> LLEN bull:email:waiting
> LLEN bull:email:active
> LLEN bull:email:completed
> LLEN bull:email:failed

# View logs
docker-compose logs -f email-service
docker-compose logs -f email-service-worker
```

## Key Differences from v1

| Feature | v1 | v2 |
|---------|----|----|
| Redis | Email service | Main app |
| API Key | Required | Removed (internal only) |
| Spring Boot | HTTP to email service | Direct Redis queue |
| Worker | Connects to local Redis | Connects to main app Redis |
| Architecture | 3 services | 2 services |

## Security

- All services on internal Docker network only
- No external ports exposed except main app
- Brevo API key stored in email service only
- Redis accessible only within Docker network

## Performance

Same as v1:
- 10 emails/sec per worker
- 3 retry attempts with exponential backoff
- 5 concurrent jobs per worker
- Horizontally scalable

---

**Version:** 2.0  
**Updated:** 2026-06-19  
**Architecture:** Worker-based, shared Redis
