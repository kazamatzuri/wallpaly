import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import fs from 'fs';

dotenv.config();

// Validate required environment variables
const requiredEnvVars = ['JWT_SECRET', 'DATABASE_URL', 'GITHUB_CLIENT_ID', 'GITHUB_CLIENT_SECRET'];
for (const envVar of requiredEnvVars) {
  if (!process.env[envVar]) {
    console.error(`Missing required environment variable: ${envVar}`);
    process.exit(1);
  }
}

// Import after dotenv.config() so env vars are available
import prisma from './lib/prisma';
import { UPLOAD_DIR } from './lib/uploads';
import authRoutes from './routes/auth';
import wallpaperRoutes from './routes/wallpapers';
import userRoutes from './routes/users';
import collectionRoutes from './routes/collections';
import { generalLimiter } from './middleware/rateLimiting';
import passport from './middleware/passport';

const app = express();
const PORT = process.env.PORT || 5000;

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// One proxy (Railway) sits in front: use the visitor's real IP and https
app.set('trust proxy', 1);

// Security middleware
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" }
}));
app.use(cors({
  origin: process.env.CORS_ORIGIN || 'http://localhost:3000',
  credentials: true
}));

// General middleware
app.use(compression());
app.use(morgan('combined'));
app.use(cookieParser());

// Serve uploaded files (before the limiter: one gallery page loads 20 images)
app.use('/uploads', express.static(UPLOAD_DIR));

app.use(generalLimiter);

// Passport middleware
app.use(passport.initialize());

// Routes
app.use('/api/auth', authRoutes);
// Before express.json(): uploads need a bigger body limit, so these routes parse their own
app.use('/api/wallpapers', wallpaperRoutes);
app.use(express.json());
app.use('/api/users', userRoutes);
app.use('/api/collections', collectionRoutes);

// Health check
app.get('/api/health', async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'healthy', timestamp: new Date().toISOString() });
  } catch (error) {
    res.status(500).json({ status: 'unhealthy', error: 'Database connection failed' });
  }
});

// 404 handler
app.use('*', (req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

// Error handler
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('Error:', err);

  // Bad or oversized JSON bodies
  if (err.expose) {
    return res.status(err.status).json({ error: err.message });
  }

  res.status(500).json({ error: 'Internal server error' });
});

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('Received SIGINT, shutting down gracefully...');
  await prisma.$disconnect();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  console.log('Received SIGTERM, shutting down gracefully...');
  await prisma.$disconnect();
  process.exit(0);
});

export const server = app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
  console.log(`📝 API docs: http://localhost:${PORT}/api`);
});