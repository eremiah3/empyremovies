import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { env } from './config.js';
import prisma from './prisma.js';
import { authenticate } from './middleware/auth.js';
import paymentRoutes from './routes/payments.js';
import webhookRoutes from './routes/webhooks.js';
import adminRoutes from './routes/admin.js';
import subscriptionRoutes from './routes/subscriptions.js';
import downloadRoutes from './routes/downloads.js';
import streamRoutes from './routes/stream.js';
import tokenRoutes from './routes/tokens.js';
import { startExpiryCron, startExpiryWarningCron } from './cron/expireSubscriptions.js';

const app = express();

// ─── Global Middleware ──────────────────────────────────

// Security headers
app.use(helmet());

// CORS — restrict to configured origins
app.use(cors({
  origin: env.CORS_ORIGINS.map((origin) => origin.trim()).filter(Boolean),
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'verif-hash'],
}));

// Trust proxy for correct IP detection behind reverse proxies
app.set('trust proxy', 1);

// Rate limiting — general API
const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' },
  // Video streaming/downloads fetch hundreds of HLS segments per movie.
  // Exempt those paths so real playback/downloads aren't blocked.
  skip: (req) =>
    req.path.startsWith('/api/stream/proxy/') ||
    req.path.startsWith('/api/downloads/stream/'),
});

// Stricter rate limiting for auth routes
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts, please try again later.' },
});

// Webhook endpoint must use raw body parser (no JSON parse) for signature verification
app.use('/api/webhooks', express.text({ type: '*/*' }), webhookRoutes);

// All other routes use JSON parser
app.use(express.json({ limit: '1mb' }));
app.use(generalLimiter);

// Apply auth limiter to payment routes
app.use('/api/payments', authLimiter);

// ─── Health Check ───────────────────────────────────────

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    environment: env.NODE_ENV,
  });
});

// ─── Routes ─────────────────────────────────────────────

app.use('/api/payments', paymentRoutes);
app.use('/api/subscriptions', subscriptionRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/downloads', downloadRoutes);
app.use('/api/stream', streamRoutes);
app.use('/api/tokens', tokenRoutes);

// ─── 404 Handler ────────────────────────────────────────

app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// ─── Global Error Handler ───────────────────────────────

app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[Global Error]', err);

  res.status(500).json({
    error: 'Internal server error',
    ...(env.isDevelopment ? { details: err.message } : {}),
  });
});

// ─── Start Server ───────────────────────────────────────

async function main() {
  try {
    // Verify database connection
    await prisma.$connect();
    console.log('[DB] Connected to database');

    // Start cron jobs
    if (env.isProduction) {
      startExpiryCron();
      startExpiryWarningCron();
    } else {
      console.log('[Cron] Skipped in development mode');
    }

    // Start HTTP server
    app.listen(env.PORT, env.HOST, () => {
      console.log(`[Server] Running on port ${env.PORT} in ${env.NODE_ENV} mode`);
      console.log(`[Server] API available at http://localhost:${env.PORT}/api`);
    });
  } catch (error) {
    console.error('[Server] Failed to start:', error);
    process.exit(1);
  }
}

// Handle graceful shutdown
process.on('SIGTERM', async () => {
  console.log('[Server] SIGTERM received, shutting down...');
  await prisma.$disconnect();
  process.exit(0);
});

process.on('SIGINT', async () => {
  console.log('[Server] SIGINT received, shutting down...');
  await prisma.$disconnect();
  process.exit(0);
});

main();
