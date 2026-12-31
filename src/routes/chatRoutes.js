import express from 'express';
import { chat } from '../controllers/chatController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { chatLimiter } from '../middleware/loginLimiter.js';

const router = express.Router();

// POST /api/chat
// Accepts student message, returns Olu response. Needs a login, then counts the message.
router.post('/', requireAuth, chatLimiter, chat);

export default router;