# FlavourWhiz Integration Guide - Email Service v2

## Overview

This guide shows how to integrate the email service v2 with your FlavourWhiz Spring Boot application.

## Architecture

```
┌─────────────────┐
│  Spring Boot    │
│   (FlavourWhiz) │
└────────┬────────┘
         │ writes jobs
         ▼
┌─────────────────┐
│  Redis (shared) │◄─────────┐
└─────────────────┘          │
                              │ reads jobs
                    ┌─────────┴─────────┐
                    │  Email Worker     │
                    └─────────┬─────────┘
                              │ HTTP POST
                              ▼
                    ┌─────────────────────┐
                    │  Email Service API  │
                    │  (Brevo Gateway)    │
                    └─────────┬───────────┘
                              │ HTTPS
                              ▼
                    ┌─────────────────────┐
                    │   Brevo API         │
                    │   (Email Delivery)  │
                    └─────────────────────┘
```

## Step 1: Update docker-compose.prod.yml

Add these services to your existing `docker-compose.prod.yml`:

```yaml
services:
  # Your existing services: postgres, backend, nginx, certbot...
  
  # Email Service API (Brevo gateway)
  email-service:
    build:
      context: ../email_service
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
    healthcheck:
      test: ["CMD", "wget", "--spider", "-q", "http://localhost:3000/health"]
      interval: 30s
      timeout: 10s
      retries: 3

  # Email Worker (connects to main Redis)
  email-service-worker:
    build:
      context: ../email_service
      dockerfile: Dockerfile
      target: worker
    restart: unless-stopped
    depends_on:
      email-service:
        condition: service_healthy
    environment:
      REDIS_HOST: redis  # Uses your existing Redis service
      REDIS_PORT: 6379
      REDIS_PASSWORD: ${REDIS_PASSWORD:-}  # If you have Redis password
      EMAIL_SERVICE_URL: http://email-service:3000
      LOG_LEVEL: info
      NODE_ENV: production
    networks:
      - flavourwhiz-network
    deploy:
      replicas: 2  # Scale as needed

# Note: volumes and networks sections already exist in your file
```

## Step 2: Update Environment Variables

Add to your `.env` file:

```bash
# Brevo Email Service
BREVO_API_KEY=xkeysib-your...here
# Optional: Redis password if you use one
REDIS_PASSWORD=
```

## Step 3: Add Maven/Gradle Dependencies

**Maven (pom.xml):**
```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-data-redis</artifactId>
</dependency>
<dependency>
    <groupId>com.fasterxml.jackson.core</groupId>
    <artifactId>jackson-databind</artifactId>
</dependency>
```

**Gradle (build.gradle):**
```gradle
implementation 'org.springframework.boot:spring-boot-starter-data-redis'
implementation 'com.fasterxml.jackson.core:jackson-databind'
```

## Step 4: Configure Redis in Spring Boot

**application.properties:**
```properties
# Redis Configuration (if not already present)
spring.redis.host=${REDIS_HOST:localhost}
spring.redis.port=${REDIS_PORT:6379}
spring.redis.password=${REDIS_PASSWORD:}
```

**Redis Configuration Class (if needed):**
```java
package com.flavourwhiz.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.data.redis.serializer.StringRedisSerializer;

@Configuration
public class RedisConfig {
    
    @Bean
    public RedisTemplate<String, String> redisTemplate(RedisConnectionFactory connectionFactory) {
        RedisTemplate<String, String> template = new RedisTemplate<>();
        template.setConnectionFactory(connectionFactory);
        template.setKeySerializer(new StringRedisSerializer());
        template.setValueSerializer(new StringRedisSerializer());
        template.setHashKeySerializer(new StringRedisSerializer());
        template.setHashValueSerializer(new StringRedisSerializer());
        template.afterPropertiesSet();
        return template;
    }
}
```

## Step 5: Create EmailQueueService

**src/main/java/com/flavourwhiz/service/EmailQueueService.java:**

```java
package com.flavourwhiz.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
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
    
    @Value("${app.base-url:https://yourdomain.com}")
    private String baseUrl;
    
    /**
     * Queue email verification
     */
    public void queueVerificationEmail(String email, String name, String verificationToken) {
        try {
            Map<String, Object> data = new HashMap<>();
            data.put("type", "verify_email");
            data.put("email", email);
            data.put("name", name);
            data.put("verificationUrl", baseUrl + "/verify?token=" + verificationToken);
            
            queueJob(data);
            log.info("Verification email queued for: {}", email);
        } catch (Exception e) {
            log.error("Failed to queue verification email for: {}", email, e);
            // Don't throw - email failures shouldn't break registration flow
        }
    }
    
    /**
     * Queue password reset email
     */
    public void queuePasswordResetEmail(String email, String name, String resetToken) {
        try {
            Map<String, Object> data = new HashMap<>();
            data.put("type", "password_reset");
            data.put("email", email);
            data.put("name", name);
            data.put("resetUrl", baseUrl + "/reset-password?token=" + resetToken);
            
            queueJob(data);
            log.info("Password reset email queued for: {}", email);
        } catch (Exception e) {
            log.error("Failed to queue password reset email for: {}", email, e);
        }
    }
    
    /**
     * Queue welcome email
     */
    public void queueWelcomeEmail(String email, String name) {
        try {
            Map<String, Object> data = new HashMap<>();
            data.put("type", "welcome");
            data.put("email", email);
            data.put("name", name);
            data.put("appUrl", baseUrl);
            
            queueJob(data);
            log.info("Welcome email queued for: {}", email);
        } catch (Exception e) {
            log.error("Failed to queue welcome email for: {}", email, e);
        }
    }
    
    /**
     * Queue notification email
     */
    public void queueNotificationEmail(String email, String name, String subject, String message) {
        try {
            Map<String, Object> data = new HashMap<>();
            data.put("type", "notification");
            data.put("email", email);
            data.put("name", name);
            data.put("subject", subject);
            data.put("message", message);
            
            queueJob(data);
            log.info("Notification email queued for: {}", email);
        } catch (Exception e) {
            log.error("Failed to queue notification email for: {}", email, e);
        }
    }
    
    /**
     * Internal: Queue job to Redis in BullMQ format
     */
    private void queueJob(Map<String, Object> jobData) throws Exception {
        String jobId = "email-" + System.currentTimeMillis() + "-" + 
                      UUID.randomUUID().toString().substring(0, 6);
        
        // BullMQ job structure
        Map<String, Object> job = new HashMap<>();
        job.put("name", "send-email");
        job.put("data", jobData);
        job.put("opts", Map.of(
            "jobId", jobId,
            "attempts", 3,
            "backoff", Map.of("type", "exponential", "delay", 2000),
            "removeOnComplete", Map.of("age", 86400, "count", 1000),
            "removeOnFail", Map.of("age", 604800)
        ));
        
        String jobJson = objectMapper.writeValueAsString(job);
        
        // Add to BullMQ queue
        redisTemplate.opsForList().leftPush("bull:email:waiting", jobId);
        redisTemplate.opsForValue().set("bull:email:" + jobId, jobJson);
        
        log.debug("Job {} queued to Redis", jobId);
    }
}
```

## Step 6: Update Your Controllers

**Example: AuthController.java:**

```java
package com.flavourwhiz.controller;

import com.flavourwhiz.service.EmailQueueService;
import com.flavourwhiz.service.UserService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
public class AuthController {
    
    private final UserService userService;
    private final EmailQueueService emailQueue;
    
    @PostMapping("/register")
    public ResponseEntity<?> register(@RequestBody RegisterRequest request) {
        // Create user
        User user = userService.createUser(request);
        
        // Generate verification token
        String token = userService.generateVerificationToken(user);
        
        // Queue verification email (non-blocking, won't fail registration)
        emailQueue.queueVerificationEmail(
            user.getEmail(),
            user.getName(),
            token
        );
        
        return ResponseEntity.ok(Map.of(
            "message", "Registration successful. Check your email to verify your account."
        ));
    }
    
    @PostMapping("/forgot-password")
    public ResponseEntity<?> forgotPassword(@RequestBody ForgotPasswordRequest request) {
        User user = userService.findByEmail(request.getEmail());
        
        if (user != null) {
            String resetToken = userService.generateResetToken(user);
            
            // Queue password reset email
            emailQueue.queuePasswordResetEmail(
                user.getEmail(),
                user.getName(),
                resetToken
            );
        }
        
        // Always return success to prevent email enumeration
        return ResponseEntity.ok(Map.of(
            "message", "If that email exists, a reset link has been sent."
        ));
    }
    
    @PostMapping("/verify")
    public ResponseEntity<?> verifyEmail(@RequestParam String token) {
        User user = userService.verifyEmail(token);
        
        // Send welcome email after successful verification
        emailQueue.queueWelcomeEmail(user.getEmail(), user.getName());
        
        return ResponseEntity.ok(Map.of(
            "message", "Email verified successfully!"
        ));
    }
}
```

## Step 7: Configure Brevo Templates

1. Go to https://app.brevo.com
2. Navigate to **Transactional** → **Templates**
3. Create these 4 templates:

### Template ID 5: Email Verification
```
Subject: Verify your FlavourWhiz account

Hi {{params.FIRSTNAME}},

Welcome to FlavourWhiz! Please verify your email address by clicking the link below:

{{params.VERIFY_URL}}

This link will expire in 24 hours.

If you didn't create an account, please ignore this email.

Thanks,
The FlavourWhiz Team
```

### Template ID 6: Password Reset
```
Subject: Reset your FlavourWhiz password

Hi {{params.FIRSTNAME}},

We received a request to reset your password. Click the link below to create a new password:

{{params.RESET_URL}}

This link will expire in 1 hour.

If you didn't request a password reset, please ignore this email or contact support if you have concerns.

Thanks,
The FlavourWhiz Team
```

### Template ID 7: Welcome Email
```
Subject: Welcome to FlavourWhiz!

Hi {{params.FIRSTNAME}},

Your email has been verified! Welcome to FlavourWhiz.

Get started here:
{{params.APP_URL}}

We're excited to have you on board!

Thanks,
The FlavourWhiz Team
```

### Template ID 8: Notification
```
Subject: {{params.SUBJECT}}

Hi {{params.FIRSTNAME}},

{{params.MESSAGE}}

Thanks,
The FlavourWhiz Team
```

## Step 8: Deploy

```bash
cd /path/to/flavourwhiz-backend

# Build and start all services
docker-compose -f docker-compose.prod.yml up -d --build

# Check email service status
docker-compose -f docker-compose.prod.yml ps email-service email-service-worker

# View logs
docker-compose -f docker-compose.prod.yml logs -f email-service
docker-compose -f docker-compose.prod.yml logs -f email-service-worker
```

## Step 9: Test Integration

### Test 1: Check Services are Running
```bash
# Health check
docker-compose exec backend curl http://email-service:3000/health

# Check Redis queue
docker-compose exec redis redis-cli KEYS "bull:email:*"
```

### Test 2: Register a Test User
```bash
curl -X POST http://localhost:8989/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "name": "Test User",
    "password": "testpassword123"
  }'
```

### Test 3: Check Queue
```bash
docker-compose exec redis redis-cli LLEN bull:email:waiting
docker-compose exec redis redis-cli LLEN bull:email:completed
```

### Test 4: Check Worker Logs
```bash
docker-compose logs -f email-service-worker | grep "Email sent successfully"
```

## Monitoring

### Queue Status
```bash
# Connect to Redis
docker-compose exec redis redis-cli

# Check queue lengths
> LLEN bull:email:waiting
> LLEN bull:email:active
> LLEN bull:email:completed
> LLEN bull:email:failed

# List recent jobs
> KEYS bull:email:email-*
```

### Service Logs
```bash
# Email service API logs
docker-compose logs -f email-service | grep ERROR

# Worker logs
docker-compose logs -f email-service-worker | grep "Processing email job"

# Spring Boot logs (check for queue errors)
docker-compose logs -f backend | grep email
```

### Scale Workers
```bash
# Increase workers if queue is building up
docker-compose -f docker-compose.prod.yml up -d --scale email-service-worker=5
```

## Troubleshooting

### Problem: Emails not sending

**Check:**
1. Brevo API key is correct in `.env`
2. Template IDs match (5, 6, 7, 8) in Brevo dashboard
3. Worker logs: `docker-compose logs email-service-worker`
4. Email service logs: `docker-compose logs email-service`

### Problem: Jobs stuck in queue

**Check:**
1. Worker is running: `docker-compose ps email-service-worker`
2. Worker can reach email service: `docker-compose exec email-service-worker wget -qO- http://email-service:3000/health`
3. Redis is accessible: `docker-compose exec email-service-worker nc -zv redis 6379`

**Solution:**
```bash
# Restart worker
docker-compose restart email-service-worker

# Scale up workers
docker-compose up -d --scale email-service-worker=3
```

### Problem: Spring Boot can't queue jobs

**Check:**
1. Redis connection in Spring Boot logs
2. RedisTemplate bean is configured
3. EmailQueueService is being injected correctly

**Test:**
```bash
# Test Redis from backend container
docker-compose exec backend redis-cli -h redis ping
```

## Removing Old SMTP Configuration

Once email service is working, remove old SMTP config:

**application.properties (remove these):**
```properties
# Remove:
# MAIL_HOST=...
# MAIL_PORT=...
# MAIL_USERNAME=...
# MAIL_PASSWORD=...
```

**docker-compose.prod.yml (remove these):**
```yaml
# Remove from backend environment:
# MAIL_HOST: ${MAIL_HOST}
# MAIL_PORT: ${MAIL_PORT}
# MAIL_USERNAME: ${MAIL_USERNAME}
# MAIL_PASSWORD: ${MAIL_PASSWORD}
```

## Performance Tuning

### Increase Worker Concurrency

Edit `email_service/src/worker.js`:
```javascript
concurrency: 10,  // Increase from 5
```

### Increase Rate Limit

Edit `email_service/src/worker.js`:
```javascript
limiter: {
  max: 20,        // Increase from 10
  duration: 1000, // emails per second
}
```

### Add More Worker Replicas

```yaml
email-service-worker:
  deploy:
    replicas: 5  # Increase from 2
```

## Security Checklist

- [ ] Brevo API key stored in `.env` (never committed)
- [ ] `.env` is in `.gitignore`
- [ ] Email service only accessible within Docker network
- [ ] Redis only accessible within Docker network
- [ ] No ports exposed externally except main app
- [ ] Worker has no external network access

---

**Integration Complete!**

Your FlavourWhiz app now has a robust, queue-based email system that:
- Doesn't block user requests
- Automatically retries failed emails
- Scales horizontally
- Logs all activity
- Handles failures gracefully
