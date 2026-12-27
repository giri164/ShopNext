/**
 * ShopNest API entry point.
 *
 * Request pipeline (order matters):
 *   security headers -> compression -> CORS -> body parsing -> input sanitising
 *   -> request id + access log -> global rate limit -> routes -> 404 -> error handler
 *
 * The file exports `app` (used by the integration tests with an in-memory
 * database) and only starts listening when run directly: `node server.js`.
 */
require('dotenv').config();
const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const morgan = require('morgan');
const mongoose = require('mongoose');
const rateLimit = require('express-rate-limit');
const connectDB = require('./config/db');
const { isEmailConfigured } = require('./services/emailService');
const { notFound, errorHandler } = require('./middleware/errorMiddleware');
const productRoutes = require('./routes/productRoutes');
const authRoutes = require('./routes/authRoutes');
const cartRoutes = require('./routes/cartRoutes');
const orderRoutes = require('./routes/orderRoutes');
const { startExpiredOrderJob } = require('./jobs/releaseExpiredOrders');
const wishlistRoutes = require('./routes/wishlistRoutes');
const recentRoutes = require('./routes/recentRoutes');
const couponRoutes = require('./routes/couponRoutes');
const adminRoutes = require('./routes/adminRoutes');
const accountRoutes = require('./routes/accountRoutes');
const pincodeRoutes = require('./routes/pincodeRoutes');
const publicRoutes = require('./routes/publicRoutes');
const sanitize = require('./middleware/sanitize');

const app = express();

// Behind a load balancer (Render, Vercel proxies, nginx) the real client IP is in
// X-Forwarded-For. Trust exactly one proxy hop when told to, so the rate limiter
// counts real visitors instead of counting the proxy as one giant user.
if (process.env.TRUST_PROXY === 'true') app.set('trust proxy', 1);
else app.set('trust proxy', false);

// Standard security headers. The API is called from another origin (the React
// site), so images/JSON may be read cross-origin.
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
}));
app.use(compression());

// CORS: only the sites listed in CLIENT_URL may call the API from a browser.
// In development the Vite dev servers are allowed automatically.
const isDevelopment = process.env.NODE_ENV !== 'production';
const allowedOrigins = (process.env.CLIENT_URL ||
  (isDevelopment ? 'http://localhost:5173,http://localhost:5174' : ''))
  .split(',')
  .map((origin) => origin.trim().replace(/\/$/, '')) // a trailing slash would never match
  .filter(Boolean);
app.use(cors({
  origin(origin, callback) {
    // No Origin header = not a browser (curl, server-to-server, health checks): allow.
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    const corsError = new Error('Origin is not allowed by CORS');
    corsError.statusCode = 403;
    return callback(corsError);
  },
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  exposedHeaders: ['X-Request-Id'], // lets the browser (and support) read the id of a failed call
  maxAge: 600,
}));

// Bulk product import carries hundreds of products, so it gets a larger body limit.
// Every other route is capped at 100 KB to blunt oversized-payload attacks.
app.use('/api/products/bulk', express.json({ limit: '2mb' }));
app.use(express.json({ limit: '100kb' }));
// Remove Mongo operators ($where, $ne ...) from input so they cannot become queries.
app.use(sanitize);

// Give every request an id. If a gateway already supplied one we keep it, so a
// single id can be followed from the load balancer through to these logs.
app.use((req, res, next) => {
  const incoming = String(req.headers['x-request-id'] || '');
  req.id = /^[\w-]{8,64}$/.test(incoming) ? incoming : crypto.randomUUID();
  res.setHeader('X-Request-Id', req.id);
  next();
});
morgan.token('id', (req) => req.id);
app.use(morgan(isDevelopment ? ':id :method :url :status :response-time ms' : ':id :method :url :status :res[content-length] - :response-time ms'));

// Global safety net: 1000 API calls per IP per 15 minutes. Sensitive routes
// (login, OTP, Google sign-in) have much stricter limits of their own.
app.use('/api', rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 1000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many requests, please try again later' },
}));

// Liveness: "the process is up". Used by Render's health check and uptime monitors.
app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

// Readiness: "the process can actually serve traffic", i.e. MongoDB is connected.
// Answers 503 while the database is down so a load balancer can stop sending traffic.
app.get('/api/ready', (req, res) => {
  const ready = mongoose.connection.readyState === 1;
  res.status(ready ? 200 : 503).json({ status: ready ? 'ready' : 'unavailable', database: ready ? 'connected' : 'disconnected' });
});

app.use('/api/products', productRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/wishlist', wishlistRoutes);
app.use('/api/recent', recentRoutes);
app.use('/api/coupons', couponRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/account', accountRoutes);
app.use('/api/pincode', pincodeRoutes);
app.use('/api', publicRoutes);

app.use(notFound);
app.use(errorHandler);

const PORT = process.env.PORT || 5000;

/**
 * Refuse to boot in production with a half-configured environment. Failing fast
 * with a clear list is far kinder than a server that starts and then fails on
 * the first sign-up. Returns the list of problems (empty when all is well).
 */
const productionProblems = () => {
  const problems = [];
  if (!process.env.MONGO_URI) problems.push('MONGO_URI is missing');
  if (!process.env.JWT_SECRET) problems.push('JWT_SECRET is missing');
  else if (process.env.JWT_SECRET.length < 32) problems.push('JWT_SECRET must be at least 32 characters');
  if (!process.env.CLIENT_URL) problems.push('CLIENT_URL is missing (the website address allowed to call this API)');
  if (!isEmailConfigured()) {
    problems.push('Configure EMAIL_PROVIDER=brevo with BREVO_API_KEY and BREVO_SENDER_EMAIL, or EMAIL_PROVIDER=smtp with SMTP_HOST, SMTP_USER and SMTP_PASS');
  }
  return problems;
};

const startServer = async () => {
  if (process.env.NODE_ENV === 'production') {
    const problems = productionProblems();
    if (problems.length) {
      console.error('Production startup blocked:\n - ' + problems.join('\n - '));
      process.exit(1);
    }
    // Not fatal: the shop works without it, the Google button simply stays hidden.
    if (!process.env.GOOGLE_CLIENT_ID) console.warn('GOOGLE_CLIENT_ID is not set: "Continue with Google" is disabled');
  }
  try {
    await connectDB();
    // Bind to all interfaces: hosting platforms route traffic to the container, not to localhost.
    const server = app.listen(PORT, '0.0.0.0', () => console.log(`Server running on port ${PORT}`));
    startExpiredOrderJob();

    // Graceful shutdown: stop accepting requests, finish the running ones, close
    // the database, then exit. A hard exit after 10 s prevents a stuck deploy.
    const shutdown = (signal) => {
      console.log(`${signal} received, shutting down`);
      server.close(async () => {
        await mongoose.disconnect();
        process.exit(0);
      });
      setTimeout(() => process.exit(1), 10000).unref();
    };
    process.once('SIGTERM', () => shutdown('SIGTERM'));
    process.once('SIGINT', () => shutdown('SIGINT'));
  } catch (err) {
    // Log the error type only: full driver errors can echo parts of the connection string.
    console.error('Server startup failed:', err.name, err.code || '');
    process.exit(1);
  }
};

if (require.main === module) startServer();

module.exports = { app, startServer, productionProblems };
