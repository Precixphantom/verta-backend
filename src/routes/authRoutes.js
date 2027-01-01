import express from 'express';
import { signup, login, getMe, updateMe, deleteMe, changePassword, forgotPassword, resetPassword } from '../controllers/authController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { forgotLimiter, loginLimiter, passwordLimiter, signupLimiter } from '../middleware/loginLimiter.js';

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

// POST /api/auth/delete
router.post('/delete', requireAuth, passwordLimiter, deleteMe); // limiter needs req.userId

// POST /api/auth/password
router.post('/password', requireAuth, passwordLimiter, changePassword); // limiter needs req.userId

// POST /api/auth/forgot
router.post('/forgot', ...forgotLimiter, forgotPassword);

// POST /api/auth/reset
router.post('/reset', resetPassword); // the link is the protection, and nobody can guess one

export default router;
