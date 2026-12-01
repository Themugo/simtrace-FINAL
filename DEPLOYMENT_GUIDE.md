# SimTrace Deployment Guide

> **Deployment warning (27 November 2026):** The Next.js deployment instructions below are historical and conflict with the current Vite/React root build. The Vercel config is now aligned to Vite (`dist`), but deployment is blocked until the root npm lockfile is regenerated and a clean build is verified. Use `docs/architecture/FRONTEND-ARCHITECTURE.md` and `docs/audit/DEPENDENCY-RECONCILIATION.md` as the current source of truth.



This guide provides step-by-step instructions for deploying SimTrace to production environments.

---

## Table of Contents

1. [Prerequisites](#prerequisites)
2. [Environment Variables](#environment-variables)
3. [Frontend Deployment (Vercel)](#frontend-deployment-vercel)
4. [Backend Deployment (Render)](#backend-deployment-render)
5. [Database Setup (MongoDB Atlas)](#database-setup-mongodb-atlas)
6. [Cache Setup (Redis)](#cache-setup-redis)
7. [Monitoring Setup (Sentry)](#monitoring-setup-sentry)
8. [Payment Integration](#payment-integration)
9. [Post-Deployment Steps](#post-deployment-steps)
10. [Troubleshooting](#troubleshooting)

---

## Prerequisites

Before deploying, ensure you have:

- GitHub account with repository access
- Vercel account (for frontend)
- Render account (for backend)
- MongoDB Atlas account (for database)
- Redis account (for caching)
- Sentry account (for error monitoring)
- Stripe account (for payment processing)
- Safaricom Daraja account (for M-Pesa payments)

---

## Environment Variables

### Required Variables

Create a `.env` file with the following variables:

```env
# Database
MONGO_URI=mongodb+srv://user:pass@cluster.mongodb.net/simtrace

# Authentication
JWT_SECRET=<32+ character random string>
ANTHROPIC_API_KEY=sk-ant-...

# Server
NODE_ENV=production
PORT=4000
ALLOWED_ORIGINS=https://simtrace-final.vercel.app,https://simtrace.site
FRONTEND_URL=https://simtrace-final.vercel.app

# Tracking

# M-Pesa (Safaricom)
MPESA_ENV=production
MPESA_CONSUMER_KEY=your_consumer_key
MPESA_CONSUMER_SECRET=your_consumer_secret
MPESA_SHORTCODE=your_shortcode
MPESA_PASSKEY=your_passkey
BACKEND_URL=https://simtrace-backend.onrender.com

# Stripe
STRIPE_SECRET_KEY=sk_live_...
STRIPE_WEBHOOK_SECRET=whsec_...

# Email (SendGrid)
SENDGRID_API_KEY=SG...
FROM_EMAIL=alerts@simtrace.site

# SMS (Africa's Talking)
AT_API_KEY=your_api_key
AT_USERNAME=your_username

# Sentry
SENTRY_DSN=https://your-sentry-dsn@sentry.io/project-id
SENTRY_ENV=production
```

### Frontend-Specific Variables

The active frontend is Vite. These are public build-time values only; never place server secrets here.

```env
VITE_API_URL=https://simtrace-backend.onrender.com
VITE_SOCKET_URL=https://simtrace-backend.onrender.com
VITE_STRIPE_PUBLISHABLE_KEY=pk_live_...
VITE_VAPID_PUBLIC_KEY=your_public_vapid_key
```

---

## Frontend Deployment (Vercel)

### Step 1: Connect Repository

1. Go to [Vercel Dashboard](https://vercel.com/dashboard)
2. Click "Add New Project"
3. Import your GitHub repository: `Themugo/simtrace-FINAL`
4. Confirm the Vite framework preset; do not select Next.js.

### Step 2: Configure Build Settings

The repository `vercel.json` configures the active Vite SPA. Verify:

- **Framework Preset:** Vite
- **Root Directory:** `./`
- **Install Command:** `npm ci` (blocked until root lockfile is regenerated)
- **Build Command:** `npm run build`
- **Output Directory:** `dist`

### Step 3: Add Environment Variables

In Vercel Dashboard → Settings → Environment Variables:

```
VITE_API_URL=https://simtrace-backend.onrender.com
VITE_SOCKET_URL=https://simtrace-backend.onrender.com
VITE_STRIPE_PUBLISHABLE_KEY=pk_live_...
VITE_VAPID_PUBLIC_KEY=your_public_vapid_key
```

### Step 4: Deploy

1. Click "Deploy"
2. Wait for build to complete
3. Your frontend will be available at: `https://simtrace-final.vercel.app`

### Step 5: Configure Domain (Optional)

1. Go to Settings → Domains
2. Add your custom domain (e.g., `simtrace.site`)
3. Configure DNS records as instructed by Vercel

---

## Backend Deployment (Render)

### Step 1: Connect Repository

1. Go to [Render Dashboard](https://dashboard.render.com)
2. Click "New +"
3. Select "Web Service"
4. Connect your GitHub repository: `Themugo/simtrace-FINAL`

### Step 2: Configure Build Settings

- **Root Directory:** `backend/`
- **Build Command:** `npm ci && npm run build`
- **Start Command:** `npm run start:prod`
- **Health Check:** `/api/health`
- **Runtime:** Node 20.x

### Step 3: Add Environment Variables

In Render Dashboard → Environment:

```
MONGO_URI=mongodb+srv://user:pass@cluster.mongodb.net/simtrace
JWT_SECRET=<32+ character random string>
FRONTEND_URL=https://simtrace-final.vercel.app
ALLOWED_ORIGINS=https://simtrace-final.vercel.app,https://simtrace.site
ANTHROPIC_API_KEY=sk-ant-...
NODE_ENV=production
PORT=4000
MPESA_ENV=production
MPESA_CONSUMER_KEY=your_consumer_key
MPESA_CONSUMER_SECRET=your_consumer_secret
MPESA_SHORTCODE=your_shortcode
MPESA_PASSKEY=your_passkey
BACKEND_URL=https://simtrace-backend.onrender.com
STRIPE_SECRET_KEY=sk_live_...
STRIPE_WEBHOOK_SECRET=whsec_...
SENDGRID_API_KEY=SG...
FROM_EMAIL=alerts@simtrace.site
AT_API_KEY=your_api_key
AT_USERNAME=your_username
SENTRY_DSN=https://your-sentry-dsn@sentry.io/project-id
SENTRY_ENV=production
```

### Step 4: Deploy

1. Click "Create Web Service"
2. Wait for deployment to complete
3. Your backend will be available at: `https://simtrace-backend.onrender.com`

### Step 5: Configure Health Check

Render checks `/api/health`. The endpoint returns HTTP 503 if the MongoDB dependency is unavailable.

---

## Database Setup (MongoDB Atlas)

### Step 1: Create Cluster

1. Go to [MongoDB Atlas](https://cloud.mongodb.com)
2. Click "Build a Database"
3. Choose "M0 Free" (for testing) or "M10+" (for production)
4. Select a region close to your backend (e.g., AWS us-east-1)

### Step 2: Configure Security

1. **Database Access:** Create a database user
   - Username: `simtrace`
   - Password: Generate a strong password
   - Authentication Method: SCRAM-SHA-256

2. **Network Access:** Whitelist IP addresses
   - For Render: Use "Allow Access from Anywhere" (0.0.0.0/0)
   - For production: Add specific Render egress IPs

### Step 3: Get Connection String

1. Click "Connect" → "Connect your application"
2. Select Node.js version 4.0 or later
3. Copy the connection string:

```
mongodb+srv://simtrace:password@cluster.mongodb.net/simtrace
```

### Step 4: Update Environment Variables

Add the connection string to:
- Render environment variables (`MONGO_URI`)
- Local `.env` file for testing

---

## Cache and background queue status

The active backend does not currently connect to Redis, and the queue manager is an in-memory simulation. Do not provision Redis as if the application were using a durable queue. A real Redis/BullMQ adapter is a tracked P1 implementation item.

---

## Monitoring Setup (Sentry)

**Not currently implemented in the active runtime.** Legacy Sentry helpers exist under the old backend generation and a Next.js-only error page imports `@sentry/nextjs`, but neither is initialized by the active Vite SPA or modular backend. The historical Sentry instructions below this guide are not a substitute for instrumentation. Add and verify frontend/backend SDKs, source maps, PII scrubbing, alert routing and release health checks before claiming production observability.
