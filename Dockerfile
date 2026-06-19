# Multi-stage build for Email Service

FROM node:20-alpine AS base
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production && npm cache clean --force
COPY src ./src

# API Server (Brevo gateway)
FROM base AS api
EXPOSE 3000
CMD ["node", "src/server.js"]

# Worker (connects to main app Redis)
FROM base AS worker
CMD ["node", "src/worker.js"]
