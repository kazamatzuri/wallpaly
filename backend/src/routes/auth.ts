import crypto from 'crypto';
import express from 'express';
import jwt from 'jsonwebtoken';
import passport from '../middleware/passport';
import { authLimiter } from '../middleware/rateLimiting';
import { authenticateToken } from '../middleware/auth';

const router = express.Router();

const isProduction = process.env.NODE_ENV === 'production';
const frontendUrl = process.env.FRONTEND_URL || process.env.CORS_ORIGIN || 'http://localhost:3000';
const stateCookie = {
  httpOnly: true,
  secure: isProduction,
  sameSite: 'lax' as const,
  path: '/api/auth',
};

// GitHub OAuth login
router.get('/github', authLimiter, (req, res, next) => {
  // state proves in the callback that this browser started the login
  const state = crypto.randomBytes(16).toString('hex');
  res.cookie('oauth_state', state, { ...stateCookie, maxAge: 10 * 60 * 1000 });
  passport.authenticate('github', { scope: ['user:email'], state })(req, res, next);
});

// GitHub OAuth callback
router.get('/github/callback',
  authLimiter,
  (req, res, next) => {
    const expected = req.cookies?.oauth_state;
    res.clearCookie('oauth_state', stateCookie);
    if (!expected || req.query.state !== expected) {
      return res.status(403).json({ error: 'Invalid login state, please sign in again' });
    }
    next();
  },
  passport.authenticate('github', { session: false, failureRedirect: frontendUrl }),
  (req, res) => {
    const user = req.user!;

    // Create JWT token
    const token = jwt.sign(
      { userId: user.id, githubId: user.githubId },
      process.env.JWT_SECRET!,
      { expiresIn: '7d' }
    );

    // Set httpOnly cookie
    res.cookie('token', token, {
      httpOnly: true,
      secure: isProduction,
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
      path: '/',
    });

    // Redirect to frontend without token in URL
    res.redirect(frontendUrl);
  }
);

// Get current user
router.get('/me', authenticateToken, (req, res) => {
  res.json({ user: req.user });
});

// Logout (clear cookie)
router.post('/logout', (req, res) => {
  res.clearCookie('token', {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'lax',
    path: '/',
  });
  res.json({ message: 'Logged out successfully' });
});

export default router;
