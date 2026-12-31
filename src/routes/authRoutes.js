import express from 'express';
import { signup, login, getMe } from '../controllers/authController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { loginLimiter, signupLimiter } from '../middleware/loginLimiter.js';

const router = express.Router();

// POST /api/auth/signup
router.post('/signup', signupLimiter, signup);

// POST /api/auth/login
router.post('/login', loginLimiter, login); // limiter runs first

// GET /api/auth/me
// Requires Authorization: Bearer <token>
router.get('/me', requireAuth, getMe);

export default router;