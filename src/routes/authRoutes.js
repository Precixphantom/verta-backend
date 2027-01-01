import express from 'express';
import { signup, login, getMe, updateMe, changePassword } from '../controllers/authController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { loginLimiter, passwordLimiter, signupLimiter } from '../middleware/loginLimiter.js';

const router = express.Router();

// POST /api/auth/signup
router.post('/signup', signupLimiter, signup);

// POST /api/auth/login
router.post('/login', loginLimiter, login); // limiter runs first

// GET /api/auth/me
// Requires Authorization: Bearer <token>
router.get('/me', requireAuth, getMe);

// PATCH /api/auth/me
router.patch('/me', requireAuth, updateMe);

// POST /api/auth/password
router.post('/password', requireAuth, passwordLimiter, changePassword); // limiter needs req.userId

export default router;